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
import { playDivision, type PyramidClub, type TableRow } from './pyramid';

/** Players in a national squad. */
export const SQUAD_SIZE = 23;
/** Nations in each group; the last group takes the remainder. */
export const GROUP_SIZE = 4;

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
 * Deal nations into groups by snake order of strength (1 to n, then n back to 1), so groups are of similar total strength.
 */
export function drawGroups(nations: PyramidClub[]): PyramidClub[][] {
  const count = Math.ceil(nations.length / GROUP_SIZE);
  const groups: PyramidClub[][] = Array.from({ length: count }, () => []);
  nations.forEach((nation, i) => {
    const lap = Math.floor(i / count),
      at = i % count;
    groups[lap % 2 === 0 ? at : count - 1 - at].push(nation);
  });
  return groups;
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
