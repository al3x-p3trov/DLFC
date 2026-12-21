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
 * Season statistics derived from the results log: player lines, team lines, league leaders,
 * records and head-to-head comparison. Nothing is stored; everything is recomputed from `log`, so it
 * can never disagree with the results.
 */

import { scheduleOf } from './fixtures';
import type { Season } from './league';
import { ovrOf, squadOf } from './market';

/** One player's season so far. Goals are counted by name for the club the player is at now. */
export interface PlayerLine {
  uid: string;
  name: string;
  club: string;
  role: string;
  ovr: number;
  apps: number;
  minutes: number;
  goals: number;
  yellows: number;
  reds: number;
}

/** Every player of every club with their season numbers. */
export function playerLines(s: Season): PlayerLine[] {
  const schedule = scheduleOf(s);
  const lines = new Map<string, PlayerLine>();
  const byName = new Map<string, PlayerLine>();
  s.sides.forEach((side, i) => {
    for (const p of squadOf(side)) {
      const line: PlayerLine = {
        uid: p.uid,
        name: p.name,
        club: side.name,
        role: p.role,
        ovr: ovrOf(p),
        apps: 0,
        minutes: 0,
        goals: 0,
        yellows: 0,
        reds: 0,
      };
      lines.set(p.uid, line);
      byName.set(i + '|' + p.name, line);
    }
  });
  for (const r of s.log) {
    for (const x of r.reports ?? []) {
      const l = lines.get(x.uid);
      if (!l) continue;
      if (x.minutes > 0) l.apps += 1;
      l.minutes += Math.max(0, x.minutes);
      l.yellows += x.yellow;
      if (x.red) l.reds += 1;
    }
    for (const g of r.goals) {
      if (g.ownGoal) continue;
      const l = byName.get(schedule[r.index][g.team] + '|' + g.name);
      if (l) l.goals += 1;
    }
  }
  return [...lines.values()];
}

/** The lines of one player, or undefined when he is not in the league. */
export const lineOf = (s: Season, uid: string): PlayerLine | undefined => playerLines(s).find((l) => l.uid === uid);

/** The leaders in each category, best first (players with a zero count are left out). */
export function leaders(s: Season, limit = 5): Record<'goals' | 'minutes' | 'cards' | 'apps', PlayerLine[]> {
  const all = playerLines(s);
  const top = (score: (l: PlayerLine) => number) =>
    all
      .filter((l) => score(l) > 0)
      .sort((a, b) => score(b) - score(a) || b.ovr - a.ovr || a.name.localeCompare(b.name))
      .slice(0, limit);
  return { goals: top((l) => l.goals), minutes: top((l) => l.minutes), cards: top((l) => l.yellows + 3 * l.reds), apps: top((l) => l.apps) };
}

/** One club's season. */
export interface TeamLine {
  side: number;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  cleanSheets: number;
  failedToScore: number;
  yellows: number;
  reds: number;
  /** Longest run without defeat. */
  unbeaten: number;
  form: ('W' | 'D' | 'L')[];
}

/** Every club's numbers, in side order. */
export function teamLines(s: Season): TeamLine[] {
  const schedule = scheduleOf(s);
  const rows: TeamLine[] = s.sides.map((side, i) => ({
    side: i,
    name: side.name,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    gf: 0,
    ga: 0,
    cleanSheets: 0,
    failedToScore: 0,
    yellows: 0,
    reds: 0,
    unbeaten: 0,
    form: [],
  }));
  const run = rows.map(() => 0);
  for (const r of s.log) {
    for (const t of [0, 1] as const) {
      const i = schedule[r.index][t];
      const row = rows[i];
      const f = r.score[t];
      const a = r.score[1 - t];
      row.played += 1;
      row.gf += f;
      row.ga += a;
      if (a === 0) row.cleanSheets += 1;
      if (f === 0) row.failedToScore += 1;
      const res = f > a ? 'W' : f === a ? 'D' : 'L';
      if (res === 'W') row.won += 1;
      else if (res === 'D') row.drawn += 1;
      else row.lost += 1;
      row.form.push(res);
      run[i] = res === 'L' ? 0 : run[i] + 1;
      row.unbeaten = Math.max(row.unbeaten, run[i]);
    }
  }
  const players = new Map(playerLines(s).map((l) => [l.uid, l]));
  for (const r of s.log)
    for (const x of r.reports ?? []) {
      const l = players.get(x.uid);
      const row = l && rows.find((q) => q.name === l.club);
      if (row) {
        row.yellows += x.yellow;
        if (x.red) row.reds += 1;
      }
    }
  rows.forEach((row) => (row.form = row.form.slice(-5)));
  return rows;
}

/** A line in the records list. */
export interface Record_ {
  title: string;
  text: string;
}

/** League records so far: biggest win, highest-scoring match, best attack and defence, longest unbeaten run. */
export function records(s: Season): Record_[] {
  if (!s.log.length) return [];
  const schedule = scheduleOf(s);
  const name = (i: number) => s.sides[i].name;
  const line = (index: number, score: readonly [number, number]) => `${name(schedule[index][0])} ${score[0]}–${score[1]} ${name(schedule[index][1])}`;
  const margin = (r: Season['log'][number]) => Math.abs(r.score[0] - r.score[1]);
  const total = (r: Season['log'][number]) => r.score[0] + r.score[1];
  const biggest = s.log.reduce((a, b) => (margin(b) > margin(a) ? b : a));
  const goalfest = s.log.reduce((a, b) => (total(b) > total(a) ? b : a));
  const teams = teamLines(s);
  const attack = [...teams].sort((a, b) => b.gf - a.gf)[0];
  const defence = [...teams].sort((a, b) => a.ga - b.ga)[0];
  const run = [...teams].sort((a, b) => b.unbeaten - a.unbeaten)[0];
  return [
    { title: 'Biggest win', text: margin(biggest) ? line(biggest.index, biggest.score) : 'No winner yet: every match was a draw' },
    { title: 'Most goals in a match', text: line(goalfest.index, goalfest.score) },
    { title: 'Best attack', text: `${attack.name}, ${attack.gf} goals in ${attack.played}` },
    { title: 'Best defence', text: `${defence.name}, ${defence.ga} against in ${defence.played}` },
    { title: 'Longest unbeaten run', text: `${run.name}, ${run.unbeaten} match${run.unbeaten === 1 ? '' : 'es'}` },
  ];
}

/** Two players side by side: each row is a label with both values and which one is higher (0, 1 or -1 for level). */
export function compare(s: Season, a: string, b: string): { label: string; values: [number, number]; better: 0 | 1 | -1 }[] | undefined {
  const x = lineOf(s, a);
  const y = lineOf(s, b);
  if (!x || !y) return undefined;
  const rows: [string, number, number][] = [
    ['Rating', x.ovr, y.ovr],
    ['Appearances', x.apps, y.apps],
    ['Minutes', x.minutes, y.minutes],
    ['Goals', x.goals, y.goals],
    ['Yellow cards', x.yellows, y.yellows],
    ['Red cards', x.reds, y.reds],
  ];
  return rows.map(([label, p, q]) => {
    const lowerIsBetter = label.includes('card');
    const better = p === q ? -1 : p > q !== lowerIsBetter ? 0 : 1;
    return { label, values: [p, q], better };
  });
}
