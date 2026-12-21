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
 * Starting a career: build a season around the chosen club and every rival in its division.
 */

import { createSeason, type Season } from '../../game/league';
import { generatedLeague, generatedSquad, tierName, type Tier } from '../../game/generate';
import { hash } from '../../game/condition';
import { buildPyramids } from '../../game/pyramid';
import { attachCareerPyramid, type CareerDivision } from '../../game/careerPyramid';
import type { ScoutMode } from '../../game/scouting';
import { selectSide, type Member } from '../../sim/clubs';
import { FORMATIONS, type MatchFormat } from '../../sim/config';

/** The generated divisions appear alongside real divisions in the same selector. */
export const GENERATED_TIERS: readonly Tier[] = [3, 4, 5];

/** All available divisions for one country, including the three generated tiers. */
export function careerDivisions(clubs: ReadonlyMap<string, Member[]>, country: string): string[] {
  if (!country) return [];
  const real = [...new Set([...clubs.values()].filter((p) => p[0][2] === country).map((p) => p[0][3]))].sort();
  return [...real, ...GENERATED_TIERS.map(tierName)];
}

/** The roster or generated league behind the currently selected country and division. */
export function careerLeague(clubs: ReadonlyMap<string, Member[]>, country: string, division: string, seed: number): Map<string, Member[]> {
  if (!country || !division) return new Map();
  const tier = GENERATED_TIERS.find((t) => tierName(t) === division);
  return tier ? generatedLeague(country, tier, seed) : new Map([...clubs].filter(([, p]) => p[0][2] === country && p[0][3] === division));
}

/**
 * Keep every roster club in its league. A short squad receives only the synthetic players it
 * needs to field a legal starting line-up, derived from the club identity and career seed.
 */
function playablePool(pool: Member[], format: MatchFormat, seed: number): Member[] {
  const count = (FORMATIONS[format][1] ?? FORMATIONS[format][0]).slots.length;
  const keepers = pool.filter((p) => p[7][0] >= 15).length;
  const needKeeper = keepers === 0 ? 1 : 0;
  const needOutfield = Math.max(0, count - 1 - (pool.length - keepers));
  if (!needKeeper && !needOutfield) return pool;
  const [, , country, division, name] = pool[0];
  const reserves = generatedSquad(name, country, 5, hash(seed, country, division, name, 'cover') % 1_000_000_000);
  const reserve = pool.every((p) => p[8][1] !== '0');
  for (const p of reserves) {
    p[3] = division;
    if (reserve) p[8][1] = '1';
  }
  return [...pool, ...reserves.filter((p) => p[7][0] >= 15).slice(0, needKeeper), ...reserves.filter((p) => p[7][0] < 15).slice(0, needOutfield)];
}

/** A new season for every club of the selected league, using `seed` for fixtures and short-squad cover. */
export function startCareer(
  home: Member[],
  clubs: Map<string, Member[]>,
  format: MatchFormat,
  seed = Math.floor(Math.random() * 1e9),
  scouting: ScoutMode = 'normal',
  world?: ReadonlyMap<string, Member[]>,
): Season {
  const sides = [selectSide(playablePool(home, format, seed), format)];
  for (const pool of clubs.values()) {
    if (pool[0][2] !== home[0][2] || pool[0][3] !== home[0][3] || pool[0][4] === home[0][4]) continue;
    sides.push(selectSide(playablePool(pool, format, seed), format));
  }
  const initialTier = GENERATED_TIERS.find((tier) => tierName(tier) === home[0][3]) ?? 1;
  const season = createSeason(sides, format, seed, scouting, initialTier);
  if (!world) return season;
  const [, , country, division] = home[0];
  const countryPlayers = [...world.values()].filter((p) => p[0][2] === country).flat();
  const real = buildPyramids(countryPlayers).pyramids.find((p) => p.country === country)?.divisions ?? [];
  const inactive = (pools: ReadonlyMap<string, Member[]>) => [...pools.values()].map((pool) => selectSide(playablePool(pool, format, seed), format));
  const divisions: CareerDivision[] = real.map((d) => ({
    name: d.name,
    tier: d.tier,
    clubs: d.name === division ? [] : inactive(careerLeague(world, country, d.name, seed)),
  }));
  for (const tier of GENERATED_TIERS) {
    const name = tierName(tier);
    divisions.push({ name, tier, clubs: name === division ? [] : inactive(generatedLeague(country, tier, seed)) });
  }
  const active = divisions.find((d) => d.name === division);
  return active ? attachCareerPyramid(season, country, active.tier, divisions) : season;
}
