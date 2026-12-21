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
 * International tournaments between national teams.
 *
 * Idea: a nation's team is its best players, wherever they play. The roster lists each player's
 * country of club, not their nationality, so a nation here is "the best players of that
 * country's leagues": a stand-in until the roster carries nationality. A tournament has a group
 * stage (every group plays home and away) followed by a single-leg knockout of the best
 * finishers, using the same repeatable scoring model as club football.
 *
 * Read next: {@link nationalTeams}, {@link tournament}.
 */

import { strength, type Member } from '../sim/clubs';
import { knockout, type Cup } from './cups';
import { drawGroups, GROUP_SIZE } from './groups';

export { drawGroups, GROUP_SIZE };
import { playDivision, type PyramidClub, type TableRow } from './pyramid';

/** Players in a national squad. */
export const SQUAD_SIZE = 23;

/** Mean rating of the best `SQUAD_SIZE` players of each country, as a team per country. */
export function nationalTeams(players: Member[]): PyramidClub[] {
  const byCountry = new Map<string, number[]>();
  for (const p of players) byCountry.set(p[2], [...(byCountry.get(p[2]) ?? []), strength(p)]);
  return [...byCountry]
    .map(([country, ratings]) => {
      const best = ratings.sort((a, b) => b - a).slice(0, SQUAD_SIZE);
      return { id: 'nation-' + country, name: country, strength: best.reduce((a, b) => a + b, 0) / best.length };
    })
    .sort((a, b) => b.strength - a.strength || a.id.localeCompare(b.id));
}

/** The result of a tournament. */
export interface Tournament {
  groups: { name: string; table: TableRow[] }[];
  /** Nations that reached the knockout, best group finishers first. */
  qualified: string[];
  cup: Cup;
  winner: string;
}

/**
 * Play a tournament. The top two of each group go through, and the best of the remaining
 * third-placed nations fill the field to a power of two (a field of 8 or 16 needs none).
 * Needs at least four nations.
 */
export function tournament(nations: PyramidClub[], seed: number): Tournament {
  if (nations.length < 4) throw Error('A tournament needs at least four nations.');
  const groups = drawGroups(nations).map((clubs, i) => {
    const name = 'Group ' + String.fromCharCode(65 + i);
    return { name, table: playDivision({ name, tier: 1, clubs }, seed + i) };
  });
  const byName = new Map(nations.map((n) => [n.name, n]));
  const direct = groups.flatMap((g) => g.table.slice(0, 2));
  const rest = groups.flatMap((g) => g.table.slice(2)).sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.id.localeCompare(b.id));
  const size = 2 ** Math.floor(Math.log2(Math.min(nations.length, direct.length + rest.length)));
  const field = [...direct, ...rest.slice(0, Math.max(0, size - direct.length))].slice(0, Math.max(size, 2));
  const qualified = field.map((r) => r.name);
  const cup = knockout(
    qualified.map((n) => byName.get(n)!),
    seed + 99,
  );
  return { groups, qualified, cup, winner: byName.get(nations.find((n) => n.id === cup.winner)!.name)!.name };
}

/** A player a national manager can pick. */
export interface Candidate {
  uid: string;
  name: string;
  club: string;
  position: string;
  rating: number;
}

/** Most players listed as candidates for a national team. */
export const CANDIDATES = 45;

/** The best players of a country's clubs, strongest first: the pool a national manager picks from. */
export function candidates(players: Member[], country: string, limit = CANDIDATES): Candidate[] {
  return players
    .filter((p) => p[2] === country)
    .map((p) => ({ uid: p[0], name: p[1], club: p[4], position: p[5], rating: strength(p) }))
    .sort((a, b) => b.rating - a.rating || a.uid.localeCompare(b.uid))
    .slice(0, limit);
}

/**
 * Check a picked squad: exactly {@link SQUAD_SIZE} different candidates, at least two goalkeepers.
 * Returns the problem, or undefined when it is fine.
 */
export function squadProblem(picked: string[], pool: Candidate[]): string | undefined {
  const known = new Map(pool.map((c) => [c.uid, c]));
  if (new Set(picked).size !== picked.length || picked.some((u) => !known.has(u))) return 'Pick players from the list, once each.';
  if (picked.length !== SQUAD_SIZE) return 'Pick exactly ' + SQUAD_SIZE + ' players (you have ' + picked.length + ').';
  if (picked.filter((u) => known.get(u)!.position === 'GK').length < 2) return 'A squad needs at least two goalkeepers.';
  return undefined;
}

/**
 * Play a tournament with one nation run by a manager: that nation's strength comes from the picked
 * squad (the mean of its ratings, like {@link nationalTeams}) instead of the automatic best 23.
 * Returns the tournament and the manager's finishing stage: 'champions', 'final', 'semi-final',
 * 'quarter-final', 'last 16', 'knockout' or 'groups'.
 */
export function managedTournament(
  nations: PyramidClub[],
  country: string,
  picked: string[],
  pool: Candidate[],
  seed: number,
): { tournament: Tournament; stage: string } {
  const known = new Map(pool.map((c) => [c.uid, c.rating]));
  const strengthOf = picked.reduce((a, u) => a + (known.get(u) ?? 0), 0) / Math.max(1, picked.length);
  const field = nations
    .map((n) => (n.name === country ? { ...n, strength: strengthOf } : n))
    .sort((a, b) => b.strength - a.strength || a.id.localeCompare(b.id));
  const t = tournament(field, seed);
  const id = field.find((n) => n.name === country)!.id;
  if (t.winner === country) return { tournament: t, stage: 'champions' };
  if (!t.qualified.includes(country)) return { tournament: t, stage: 'groups' };
  const rounds = t.cup.rounds;
  let reached = 0;
  rounds.forEach((r, i) => {
    if (r.some((tie) => tie.a === id || tie.b === id)) reached = i;
  });
  const fromEnd = rounds.length - 1 - reached;
  return { tournament: t, stage: ['final', 'semi-final', 'quarter-final', 'last 16'][fromEnd] ?? 'knockout' };
}

/** The automatic squad: the two best goalkeepers and the best outfield players for the rest. */
export function autoPick(pool: Candidate[]): string[] {
  const keepers = pool.filter((c) => c.position === 'GK').slice(0, 2);
  const rest = pool.filter((c) => !keepers.includes(c)).slice(0, SQUAD_SIZE - keepers.length);
  return [...keepers, ...rest].map((c) => c.uid);
}
