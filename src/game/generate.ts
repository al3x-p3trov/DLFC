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
 * Generated clubs for lower divisions and for clubs the manager creates. Everything is derived
 * deterministically from a seed, and a generated player's uid (`g:<tier>:<seed>:<n>`) is enough to
 * rebuild the player, so saves never need to store their attributes.
 */

import { hash } from './condition';
import type { Member } from '../sim/clubs';

/** Divisions below the real first and second tiers: tier 3, 4 or 5, weaker as the number grows. */
export type Tier = 3 | 4 | 5;

/** The name shown for a generated division. */
export const tierName = (tier: Tier): string => ({ 3: 'Third Division', 4: 'Fourth Division', 5: 'Fifth Division' })[tier] + ' (generated)';

/** Attribute level (1 to 20) around which a tier's players cluster: gives an overall near 54, 46 and 38. */
const BASE: Record<Tier, number> = { 3: 9.9, 4: 8.4, 5: 6.9 };

const PLACES = [
  'Northvale',
  'Ashford',
  'Redbrook',
  'Highmoor',
  'Stonebridge',
  'Eastwick',
  'Lakeside',
  'Marlow',
  'Fairhaven',
  'Kingsfield',
  'Westmere',
  'Oakhurst',
  'Brightwater',
  'Dunmore',
  'Silverton',
  'Harcourt',
  'Wexley',
  'Thornbury',
  'Cresswell',
  'Pinehill',
];
const SUFFIX = ['United', 'Rovers', 'Athletic', 'Town', 'City', 'Wanderers', 'Albion', 'Rangers', 'Argyle', 'Olympic'];
const FIRST = [
  'Marco',
  'Elias',
  'Tomas',
  'Ivan',
  'Pedro',
  'Luca',
  'Jonas',
  'Mateo',
  'Stefan',
  'Rui',
  'Anton',
  'Kemal',
  'Hugo',
  'Niko',
  'Felix',
  'Omar',
  'Dario',
  'Sven',
  'Yusuf',
  'Leon',
];
const LAST = [
  'Alonso',
  'Fischer',
  'Marin',
  'Varga',
  'Costa',
  'Novak',
  'Haas',
  'Ruiz',
  'Berg',
  'Duarte',
  'Kovac',
  'Lindgren',
  'Moretti',
  'Okafor',
  'Petrov',
  'Quint',
  'Rossi',
  'Silva',
  'Teixeira',
  'Weber',
  'Zanetti',
  'Arslan',
  'Bakker',
  'Demir',
];

/** Roles of the eighteen players of a generated squad, in order. */
const ROLES = ['GK', 'GK', 'DC', 'DL', 'DR', 'DC', 'DL', 'DR', 'MC', 'MC', 'DM', 'ML', 'MR', 'MC', 'STC', 'STC', 'AMC', 'STC'] as const;
/** Position labels used by the roster, in order. */
const LABELS = ['GK', 'SW', 'DL', 'DC', 'DR', 'DM', 'ML', 'MC', 'MR', 'AML', 'AMC', 'AMR', 'STC', 'WBL', 'WBR'] as const;

/** One generated player by uid, or undefined when the uid is not a valid generated one. */
export function generatedPlayer(uid: string, club = '', country = '', division = ''): Member | undefined {
  const m = /^g:([345]):(\d{1,10}):(\d{1,2})$/.exec(uid);
  if (!m) return undefined;
  const tier = Number(m[1]) as Tier;
  const seed = Number(m[2]);
  const n = Number(m[3]);
  if (n >= ROLES.length) return undefined;
  const role = ROLES[n];
  const gk = role === 'GK';
  const attrs = Array.from({ length: 47 }, (_, i) => {
    const keeper = i >= 36;
    if (keeper) return gk ? clamp(BASE[tier] + 4 + (hash(seed, n, i) % 5) - 2) : 1 + (hash(seed, n, i) % 3);
    return clamp(BASE[tier] + (hash(seed, n, i) % 5) - 2 + (gk && i >= 8 && i < 36 ? -3 : 0));
  });
  const where = LABELS.indexOf(role);
  const pos = LABELS.map((_, i) => (gk ? (i === 0 ? 20 : 1) : i === where ? 18 : Math.abs(i - where) === 1 ? 12 : 1));
  const name = FIRST[hash(seed, n, 'f') % FIRST.length] + ' ' + LAST[hash(seed, n, 'l') % LAST.length];
  return [uid, name, country, division, club, role, attrs, pos, [String(100 + (hash(seed, n, 'id') % 900)), '0', '', '', 'false', '', '', '']];
}

const clamp = (n: number): number => Math.max(1, Math.min(20, Math.round(n)));

/** A whole generated squad. */
export function generatedSquad(club: string, country: string, tier: Tier, seed: number): Member[] {
  const division = tierName(tier);
  return ROLES.map((_, n) => generatedPlayer(`g:${tier}:${seed}:${n}`, club, country, division)!);
}

/** Valid names for a club the manager creates: 2 to 30 letters, digits, spaces and . ' - characters. */
export const validClubName = (name: string): boolean => /^[\p{L}\p{N}][\p{L}\p{N}' .-]{1,29}$/u.test(name.trim());

/** A club name from a seed that is not in `taken`. */
export function generatedName(seed: number, taken: ReadonlySet<string>): string {
  for (let i = 0; i < 400; i++) {
    const name = PLACES[hash(seed, i, 'p') % PLACES.length] + ' ' + SUFFIX[hash(seed, i, 's') % SUFFIX.length];
    if (!taken.has(name)) return name;
  }
  return 'Club ' + seed;
}

/** `count` generated clubs of one tier in a country, keyed like roster clubs: `country / division / club`. */
export function generatedLeague(country: string, tier: Tier, seed: number, count = 16, taken: ReadonlySet<string> = new Set()): Map<string, Member[]> {
  const out = new Map<string, Member[]>();
  const names = new Set(taken);
  for (let i = 0; i < count; i++) {
    const clubSeed = hash(seed, tier, country, i) % 1_000_000_000;
    const name = generatedName(clubSeed, names);
    names.add(name);
    out.set(`${country} / ${tierName(tier)} / ${name}`, generatedSquad(name, country, tier, clubSeed));
  }
  return out;
}

/** A club the manager designs. `short` is the three-letter code on scoreboards. */
export interface ClubSpec {
  name: string;
  short: string;
  country: string;
  tier: Tier;
}

/** The map holding the created club (first) and its generated rivals. */
export function createdLeague(spec: ClubSpec, seed: number): { key: string; clubs: Map<string, Member[]> } {
  const name = spec.name.trim().replace(/\s+/g, ' ');
  if (!validClubName(name)) throw Error('Choose a club name of 2 to 30 letters, numbers, spaces, dots, apostrophes or hyphens.');
  const homeSeed = hash(seed, name, 'home') % 1_000_000_000;
  const key = `${spec.country} / ${tierName(spec.tier)} / ${name}`;
  const clubs = new Map<string, Member[]>([[key, generatedSquad(name, spec.country, spec.tier, homeSeed)]]);
  for (const [k, v] of generatedLeague(spec.country, spec.tier, seed, 15, new Set([name]))) clubs.set(k, v);
  return { key, clubs };
}

/** Clean a short name: up to three letters or digits, upper case; falls back to the name's first letters. */
export function cleanShort(short: string, name: string): string {
  const pick = (t: string) =>
    t
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3);
  return pick(short).length >= 2 ? pick(short) : pick(name) || 'FC';
}
