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
 * Saved line-ups and the captain. A saved line-up remembers a formation and who plays in each slot;
 * loading it puts those players back, filling the slot of anyone who has left or is no longer in the
 * squad with the best player of that role. The captain is the club's chosen leader, shown on the
 * tactics screen and the line-up.
 */

import type { Starter } from '../sim/clubs';
import { FORMATIONS } from '../sim/config';
import type { Season } from './league';
import { ovrOf, squadOf } from './market';

/** A remembered formation and the players in its slots, by uid. */
export interface SavedLineup {
  name: string;
  formation: number;
  starters: string[];
}

/** Line-ups a manager can keep. */
export const MAX_LINEUPS = 5;

type Result = { ok: true; season: Season; message?: string } | { ok: false; reason: string };

/** The line-ups saved so far. */
export const lineupsOf = (s: Season): SavedLineup[] => s.lineups ?? [];

/** Remember the current formation and eleven under an automatic name. */
export function saveLineup(s: Season): Result {
  const list = lineupsOf(s);
  if (list.length >= MAX_LINEUPS) return { ok: false, reason: 'You can keep ' + MAX_LINEUPS + ' line-ups. Delete one first.' };
  const side = s.sides[0];
  const index = side.formation ?? 1;
  const formation = FORMATIONS[s.format][index];
  if (!formation) return { ok: false, reason: 'Unknown formation.' };
  const used = new Set(list.map((l) => l.name));
  let n = 1;
  while (used.has(formation.name + ' #' + n)) n++;
  const saved: SavedLineup = { name: formation.name + ' #' + n, formation: index, starters: side.starters.map((p) => p.uid) };
  return { ok: true, season: { ...s, lineups: [...list, saved] }, message: 'Saved ' + saved.name + '.' };
}

/** Delete a saved line-up. */
export function deleteLineup(s: Season, at: number): Result {
  const list = lineupsOf(s);
  if (!list[at]) return { ok: false, reason: 'No such line-up.' };
  return { ok: true, season: { ...s, lineups: list.filter((_, i) => i !== at) } };
}

/** Bring back a saved line-up. Players who have left are replaced by the best of their slot's role. */
export function loadLineup(s: Season, at: number): Result {
  const saved = lineupsOf(s)[at];
  if (!saved) return { ok: false, reason: 'No such line-up.' };
  const slots = FORMATIONS[s.format][saved.formation]?.slots;
  if (!slots) return { ok: false, reason: 'That formation is not available.' };
  const side = s.sides[0];
  const squad = squadOf(side);
  const byUid = new Map(squad.map((p) => [p.uid, p]));
  const taken = new Set<string>();
  const picked: (Starter | undefined)[] = saved.starters.map((uid) => {
    const p = byUid.get(uid);
    if (!p || taken.has(uid)) return undefined;
    taken.add(uid);
    return p;
  });
  let replaced = 0;
  const starters = slots.map((slot, i) => {
    const kept = picked[i];
    if (kept) return kept;
    const pool = squad.filter((p) => !taken.has(p.uid));
    const same = pool.filter((p) => p.role === slot.role);
    const best = [...(same.length ? same : pool)].sort((a, b) => ovrOf(b) - ovrOf(a) || a.uid.localeCompare(b.uid))[0];
    if (!best) return undefined;
    taken.add(best.uid);
    replaced++;
    return best;
  });
  if (starters.some((p) => !p)) return { ok: false, reason: 'Not enough players for this line-up.' };
  const xi = starters as Starter[];
  const ids = new Set(xi.map((p) => p.uid));
  const bench = squad.filter((p) => !ids.has(p.uid)).sort((a, b) => ovrOf(b) - ovrOf(a));
  return {
    ok: true,
    season: { ...s, sides: s.sides.map((x, i) => (i === 0 ? { ...x, starters: xi, bench, formation: saved.formation } : x)) },
    message: 'Loaded ' + saved.name + (replaced ? '; ' + replaced + ' player' + (replaced === 1 ? '' : 's') + ' replaced.' : '.'),
  };
}

/** How important the manager says a player is. */
export const SQUAD_RANKS = ['key', 'first', 'rotation', 'prospect'] as const;
export type SquadRank = (typeof SQUAD_RANKS)[number];

/** Display names of the squad ranks. */
export const RANK_NAMES: Record<SquadRank, string> = { key: 'Key player', first: 'First team', rotation: 'Rotation', prospect: 'Prospect' };

/** The rank the manager gave a player, or the one his rating suggests (best 3 key, next 8 first team, next 15 rotation, the rest prospect). */
export function rankOfPlayer(s: Season, uid: string): SquadRank {
  const set = s.ranks?.[uid];
  if (set) return set;
  const ordered = [...squadOf(s.sides[0])].sort((a, b) => ovrOf(b) - ovrOf(a) || a.uid.localeCompare(b.uid));
  const at = ordered.findIndex((p) => p.uid === uid);
  return at < 3 ? 'key' : at < 11 ? 'first' : at < 26 ? 'rotation' : 'prospect';
}

/** Give a player a squad rank; choosing the one he already has by rating clears the setting. */
export function setRank(s: Season, uid: string, rank: SquadRank): Result {
  if (!SQUAD_RANKS.includes(rank)) return { ok: false, reason: 'Unknown rank.' };
  if (!squadOf(s.sides[0]).some((p) => p.uid === uid)) return { ok: false, reason: 'He is not in your squad.' };
  return { ok: true, season: { ...s, ranks: { ...s.ranks, [uid]: rank } } };
}

/** Key players who were left out of the last match this club played: worth a look. */
export function rankMismatches(s: Season): { uid: string; note: string }[] {
  const reports = s.log[s.log.length - 1]?.reports ?? [];
  const mine = new Set(squadOf(s.sides[0]).map((p) => p.uid));
  const mineReports = reports.filter((r) => mine.has(r.uid));
  if (!mineReports.length) return [];
  const played = new Set(mineReports.filter((r) => r.minutes > 0).map((r) => r.uid));
  return squadOf(s.sides[0])
    .filter((p) => rankOfPlayer(s, p.uid) === 'key' && !played.has(p.uid))
    .map((p) => ({ uid: p.uid, note: p.name + ' is a key player but did not play last time.' }));
}

/** Name the captain from the squad, or clear him with `undefined`. */
export function setCaptain(s: Season, uid: string | undefined): Result {
  if (uid !== undefined && !squadOf(s.sides[0]).some((p) => p.uid === uid)) return { ok: false, reason: 'He is not in your squad.' };
  const { captain: _old, ...rest } = s;
  void _old;
  return { ok: true, season: uid === undefined ? (rest as Season) : { ...rest, captain: uid } };
}

/** The captain, if he is still at the club. */
export const captainOf = (s: Season): Starter | undefined => squadOf(s.sides[0]).find((p) => p.uid === s.captain);

/** Throw unless saved ranks are well formed. */
export function validateRanks(value: unknown): void {
  if (value === undefined) return;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid ranks');
  for (const [uid, rank] of Object.entries(value as Record<string, unknown>)) {
    if (uid.length === 0 || uid.length > 64 || !SQUAD_RANKS.includes(rank as SquadRank)) throw Error('Invalid ranks');
  }
}

/** Throw unless saved line-ups are well formed. */
export function validateLineups(value: unknown, format: Season['format']): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length > MAX_LINEUPS) throw Error('Invalid line-ups');
  for (const l of value as SavedLineup[]) {
    const slots = Number.isInteger(l?.formation) ? FORMATIONS[format][l.formation]?.slots : undefined;
    if (
      !slots ||
      typeof l.name !== 'string' ||
      !/^[\p{L}\p{N}#' .-]{1,24}$/u.test(l.name) ||
      !Array.isArray(l.starters) ||
      l.starters.length !== slots.length ||
      l.starters.some((u) => typeof u !== 'string' || u.length === 0 || u.length > 64)
    )
      throw Error('Invalid line-ups');
  }
}
