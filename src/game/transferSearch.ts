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
 * Transfer searches use the manager's scouted rating, not the hidden current ability.
 * Candidates carry their current club and league identity so the same filters and result
 * table can be used for local and global recruitment.
 */

import type { Member, Starter } from '../sim/clubs';
import type { Role } from '../sim/config';
import type { Season } from './league';
import { abilityOf } from './playerAbility';
import { careerDivision } from './careerPyramid';
import { regionOf, divisionOf } from './regions';
import { freeAgents, yearsLeft } from './contracts';
import { squadOf, valueOf } from './market';
import { scoutedRating } from './scouting';

/** One available recruitment target. */
export interface TransferCandidate {
  player: Starter;
  clubId?: string;
  club: string;
  country: string;
  division: string;
  free: boolean;
}

/** Optional search criteria; values are in game currency thousands and ages in years. */
export interface TransferFilters {
  name?: string;
  role?: Role;
  minAge?: number;
  maxAge?: number;
  minRating?: number;
  maxRating?: number;
  minValue?: number;
  maxValue?: number;
  country?: string;
  division?: string;
  expiring?: boolean;
  freeOnly?: boolean;
}

/** One result, with the displayed age, value and scouted rating calculated once. */
export interface TransferRow extends TransferCandidate {
  age: number;
  value: number;
  rating: number;
}

/** Recruitment result table sort fields. */
export type TransferSort = 'name' | 'age' | 'club' | 'value';

/** Available league rivals and released players. */
export function transferPool(s: Season, roster: readonly Member[]): TransferCandidate[] {
  const members = new Map(roster.map((p) => [p[0], p]));
  const division = careerDivision(s);
  const local = s.sides
    .slice(1)
    .flatMap((side) => squadOf(side).map((player) => ({ player, clubId: side.id, club: side.name, country: regionOf(side.id) ?? '', division, free: false })));
  const released = freeAgents(s).map((player) => {
    const source = members.get(player.uid);
    return { player, club: 'Free agent', country: source?.[2] ?? '', division: source?.[3] ?? '', free: true };
  });
  return [...local, ...released];
}

/** Countries and divisions from the roster and currently registered clubs. */
export function transferOptions(s: Season, roster: readonly Member[]): { countries: string[]; divisions: string[] } {
  const countries = new Set(roster.map((p) => p[2]));
  const divisions = new Set(roster.map((p) => p[3]));
  for (const side of s.sides) {
    countries.add(regionOf(side.id) ?? '');
    divisions.add(divisionOf(side.id) ?? '');
  }
  divisions.add(careerDivision(s));
  return { countries: [...countries].filter(Boolean).sort(), divisions: [...divisions].filter(Boolean).sort() };
}

const within = (value: number, min?: number, max?: number): boolean => (min === undefined || value >= min) && (max === undefined || value <= max);

/** Filter the complete candidate pool by the criteria entered on the search form. */
export function searchTransfers(s: Season, candidates: readonly TransferCandidate[], filters: TransferFilters): TransferRow[] {
  const name = filters.name?.trim().toLocaleLowerCase();
  const results: TransferRow[] = [];
  for (const candidate of candidates) {
    const { player } = candidate;
    if (name && !player.name.toLocaleLowerCase().includes(name)) continue;
    if (filters.role && player.role !== filters.role) continue;
    if (filters.country && candidate.country !== filters.country) continue;
    if (filters.division && candidate.division !== filters.division) continue;
    if (filters.freeOnly && !candidate.free) continue;
    if (filters.expiring && (candidate.free || yearsLeft(player) > 1)) continue;
    const age = abilityOf(player).age;
    if (!within(age, filters.minAge, filters.maxAge)) continue;
    const rating = scoutedRating(s, player).estimate;
    if (!within(rating, filters.minRating, filters.maxRating)) continue;
    const value = valueOf(player);
    if (!within(value, filters.minValue, filters.maxValue)) continue;
    results.push({ ...candidate, age, rating, value });
  }
  return results;
}

/** Sort results by the selected column, with a stable player-ID tie-break. */
export function sortTransfers(rows: readonly TransferRow[], field: TransferSort, descending: boolean): TransferRow[] {
  const compare = (a: TransferRow, b: TransferRow): number => {
    switch (field) {
      case 'name':
        return a.player.name.localeCompare(b.player.name);
      case 'age':
        return a.age - b.age;
      case 'club':
        return a.club.localeCompare(b.club);
      case 'value':
        return a.value - b.value;
    }
  };
  return [...rows].sort((a, b) => (descending ? -1 : 1) * compare(a, b) || a.player.uid.localeCompare(b.player.uid));
}
