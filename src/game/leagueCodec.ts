/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/**
 * Version-two career storage uses a compact fixture log. The runtime keeps readable result
 * objects, while backups and IndexedDB store short numeric arrays, a dictionary of report
 * player IDs and implicit sequential fixture indices/seeds.
 */

import type { PlayerReport } from './condition';
import type { Result, Season } from './league';

type Flag = 0 | 1;
type CompactGoal = [minute: number, team: number, name: string, ownGoal: Flag];
type CompactReport = [player: number, minutes: number, yellow: number, red: Flag, physio?: number, coach?: number, load?: number];
type CompactResult = [mode: number, home: number, away: number, goals: CompactGoal[], reports: CompactReport[] | null, money: [number, number] | null];

/** Saved and exported representation of a version-two career. */
export type CompactSeason = Omit<Season, 'log'> & { reportUids: string[]; log: CompactResult[] };

const MODES: readonly Result['mode'][] = ['play', 'sim', 'holiday'];

/** Convert the full runtime season to its compact disk representation. */
export function encodeSeason(s: Season): CompactSeason {
  const reportUids: string[] = [];
  const byUid = new Map<string, number>();
  const id = (uid: string) => {
    const seen = byUid.get(uid);
    if (seen !== undefined) return seen;
    const index = reportUids.length;
    reportUids.push(uid);
    byUid.set(uid, index);
    return index;
  };
  const report = (r: PlayerReport): CompactReport => {
    const base: CompactReport = [id(r.uid), r.minutes, r.yellow, r.red ? 1 : 0];
    if (r.care) {
      base.push(r.care.physio, r.care.coach);
      if (r.care.load !== undefined) base.push(r.care.load);
    }
    return base;
  };
  const log = s.log.map((r): CompactResult => [
    MODES.indexOf(r.mode),
    r.score[0],
    r.score[1],
    r.goals.map((g) => [g.minute, g.team, g.name, g.ownGoal ? 1 : 0]),
    r.reports?.map(report) ?? null,
    r.money ?? null,
  ]);
  return { ...s, reportUids, log };
}

/** Decode the compact log; the caller subsequently validates the resulting career state. */
export function decodeSeason(s: CompactSeason): Season {
  if (
    !Array.isArray(s.reportUids) ||
    new Set(s.reportUids).size !== s.reportUids.length ||
    s.reportUids.some((uid) => typeof uid !== 'string' || !uid || uid.length >= 180) ||
    !Array.isArray(s.log)
  )
    throw Error('Invalid compact career log');
  const flag = (n: unknown) => n === 0 || n === 1;
  const report = (r: CompactReport): PlayerReport => {
    if (!Array.isArray(r) || ![4, 6, 7].includes(r.length) || !Number.isInteger(r[0]) || !s.reportUids[r[0]] || !flag(r[3])) {
      throw Error('Invalid compact player report');
    }
    const [player, minutes, yellow, red, physio, coach, load] = r;
    const out: PlayerReport = { uid: s.reportUids[player], minutes, yellow, red: red === 1 };
    if (r.length >= 6) {
      out.care = { physio: physio!, coach: coach!, ...(r.length === 7 ? { load: load as -1 | 0 | 1 } : {}) };
    }
    return out;
  };
  const log = s.log.map((r, index): Result => {
    if (
      !Array.isArray(r) ||
      r.length !== 6 ||
      !Number.isInteger(r[0]) ||
      !MODES[r[0]] ||
      !Array.isArray(r[3]) ||
      (r[4] !== null && !Array.isArray(r[4])) ||
      (r[5] !== null && !Array.isArray(r[5]))
    ) {
      throw Error('Invalid compact fixture');
    }
    const [mode, home, away, goals, reports, money] = r;
    return {
      index,
      seed: s.seed + index,
      mode: MODES[mode],
      score: [home, away],
      goals: goals.map((g) => {
        if (!Array.isArray(g) || g.length !== 4 || !flag(g[3])) throw Error('Invalid compact goal');
        return { minute: g[0], team: g[1], name: g[2], ownGoal: g[3] === 1 };
      }),
      ...(reports !== null ? { reports: reports.map(report) } : {}),
      ...(money !== null ? { money } : {}),
    };
  });
  const { reportUids: _dictionary, ...rest } = s;
  void _dictionary;
  return { ...rest, log };
}
