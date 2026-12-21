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

import { benchStarter, type Member, type Starter } from '../sim/clubs';
import type { Role } from '../sim/config';
import type { Season } from './league';
import { abilityOf, initializeAbility, memberAbility } from './playerAbility';
import { careerClubs, careerDivision } from './careerPyramid';
import { buildPyramids } from './pyramid';
import { regionOf, divisionOf } from './regions';
import { freeAgents, yearsLeft } from './contracts';
import { marketOf, rankIn, squadOf, valueOf } from './market';
import { scoutedRating } from './scouting';

/** One available recruitment target. */
export interface TransferCandidate {
  player: Starter;
  /** `league` rivals play in your division, `pyramid` clubs in your country's other divisions, `world` clubs elsewhere. */
  where: 'league' | 'pyramid' | 'world' | 'free';
  clubId?: string;
  club: string;
  country: string;
  division: string;
  free: boolean;
  /** His place in his own club's squad by rating (1 is the best); absent for free agents. */
  rank?: number;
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

/** What the roster says about one club's identity, keyed by roster player id, built once per roster. */
interface WorldIndex {
  members: Map<string, Member>;
  tiers: Map<string, number>;
  built: Map<number, { player: Starter; member: Member }[]>;
  /** Roster members of each club, strongest first. */
  clubs: Map<string, string[]>;
}
const indexes = new WeakMap<readonly Member[], WorldIndex>();

function indexOf(roster: readonly Member[]): WorldIndex {
  let index = indexes.get(roster);
  if (!index) {
    const tiers = new Map<string, number>();
    for (const pyramid of buildPyramids(roster as Member[]).pyramids)
      for (const d of pyramid.divisions) tiers.set(JSON.stringify([pyramid.country, d.name]), Math.min(5, d.tier));
    const clubs = new Map<string, { uid: string; current: number }[]>();
    for (const m of roster) {
      const id = worldClubId(m);
      const list = clubs.get(id) ?? [];
      list.push({ uid: m[0], current: memberAbility(m).current });
      clubs.set(id, list);
    }
    index = {
      members: new Map(roster.map((p) => [p[0], p])),
      tiers,
      built: new Map(),
      clubs: new Map([...clubs].map(([id, l]) => [id, l.sort((a, b) => b.current - a.current || (a.uid < b.uid ? -1 : 1)).map((x) => x.uid)])),
    };
    indexes.set(roster, index);
  }
  return index;
}

/** The squad-player form of a roster member in a given career year; older careers see older players. */
export function worldStarter(roster: readonly Member[], member: Member, year: number): Starter {
  const tier = indexOf(roster).tiers.get(JSON.stringify([member[2], member[3]])) ?? 3;
  const base = initializeAbility({ ...benchStarter(member), leagueTier: tier });
  return { ...base, age: (base.age ?? 25) + Math.max(0, year - 1) };
}

/** The club id the roster gives a member, matching `selectSide`. */
export const worldClubId = (member: Member): string => 'club-' + JSON.stringify(member.slice(2, 5));

/** Roster members as players, built once per career year. */
function worldPlayers(roster: readonly Member[], year: number): { player: Starter; member: Member }[] {
  const index = indexOf(roster);
  let list = index.built.get(year);
  if (!list) {
    index.built.clear();
    list = roster.map((member) => ({ member, player: worldStarter(roster, member, year) }));
    index.built.set(year, list);
  }
  return list;
}

/** One roster player as a candidate, whether he is in your division, your country's other divisions or abroad. */
export function worldCandidate(s: Season, roster: readonly Member[], uid: string): TransferCandidate | undefined {
  return transferPool(s, roster).find((c) => c.player.uid === uid);
}

/**
 * Every player you could sign: rivals in your league, the other divisions of your country, every
 * club in the roster, and released free agents. A player already at a club in the save, or in a deal this
 * season, appears once, where he plays now.
 */
export function transferPool(s: Season, roster: readonly Member[]): TransferCandidate[] {
  const index = indexOf(roster);
  const division = careerDivision(s);
  const taken = new Set<string>();
  const local: TransferCandidate[] = [];
  for (const side of s.sides) {
    for (const player of squadOf(side)) {
      taken.add(player.uid);
      if (side !== s.sides[0])
        local.push({
          player,
          where: 'league',
          clubId: side.id,
          club: side.name,
          country: regionOf(side.id) ?? '',
          division,
          free: false,
          rank: rankIn(squadOf(side), player.uid),
        });
    }
  }
  const inactive = new Map(
    careerClubs(s)
      .filter((side) => !s.sides.includes(side))
      .map((side) => [side.id, side]),
  );
  const elsewhere: TransferCandidate[] = [];
  for (const side of inactive.values())
    for (const player of squadOf(side)) {
      if (taken.has(player.uid)) continue;
      taken.add(player.uid);
      const source = index.members.get(player.uid);
      elsewhere.push({
        player,
        where: 'pyramid',
        clubId: side.id,
        club: side.name,
        country: regionOf(side.id) ?? '',
        division: source?.[3] ?? '',
        free: false,
        rank: rankIn(squadOf(side), player.uid),
      });
    }
  const released = freeAgents(s).map((player): TransferCandidate => {
    taken.add(player.uid);
    const source = index.members.get(player.uid);
    return { player, where: 'free', club: 'Free agent', country: source?.[2] ?? '', division: source?.[3] ?? '', free: true };
  });
  const loaned = new Set(marketOf(s).deals.map((d) => d.uid));
  const world: TransferCandidate[] = [];
  for (const { member, player } of worldPlayers(roster, s.year)) {
    if (taken.has(member[0]) || loaned.has(member[0])) continue;
    const clubId = worldClubId(member);
    world.push({
      player,
      where: 'world',
      clubId,
      club: member[4],
      country: member[2],
      division: member[3],
      free: false,
      rank: 1 + (index.clubs.get(clubId)?.indexOf(member[0]) ?? 99),
    });
  }
  return [...local, ...elsewhere, ...released, ...world];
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
