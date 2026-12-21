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
 * Youth development: every summer each club's academy produces new prospects, and young
 * players already in the squad grow.
 *
 * Idea: a better academy makes better prospects, not more of them. Prospects are invented
 * (fictional names built from syllables), so the feature adds no real-person data. Young
 * players carry `growth`, the number of seasons of improvement left; clubs also release their
 * weakest reserves so squads stay a sensible size. Everything is deterministic: names and
 * ratings come from a hash of the season seed, club and slot.
 *
 * Read next: {@link intake}, {@link develop}.
 */

import type { ClubSide, Starter } from '../sim/clubs';
import { hash } from './condition';
import { bestXI, ovrOf, squadOf } from './market';
import type { Role } from '../sim/config';

/** Prospects each academy delivers every summer. */
export const INTAKE_SIZE = 2;
/** Seasons a prospect keeps improving. */
export const GROWTH_SEASONS = 3;
/** Rating points a growing player gains each summer. */
export const GROWTH_PER_SEASON = 3;
/** Clubs release their weakest reserves above this squad size. */
export const MAX_SQUAD = 24;

const FIRST = ['Ar', 'Bel', 'Cor', 'Dan', 'El', 'Fen', 'Gar', 'Hal', 'Il', 'Jor', 'Kal', 'Lun', 'Mar', 'Nor', 'Ost', 'Pen', 'Ral', 'Sev', 'Tor', 'Vel'];
const LAST = ['an', 'ek', 'ia', 'or', 'us', 'ard', 'ell', 'ion', 'ova', 'ský', 'ez', 'ini'];
const FAMILY = ['Ashdown', 'Brightwell', 'Calloway', 'Dunmore', 'Eastcott', 'Fairlight', 'Grayson', 'Holloway', 'Ironside', 'Kestrel', 'Lockhart', 'Marlowe'];

/** The roles prospects take, in the proportions of a normal squad. */
const ROLES: Starter['role'][] = ['DEF', 'DEF', 'MID', 'MID', 'FWD', 'GK'];

/** An invented prospect for a club's academy. `level` (1 to 5) lifts the rating range. */
export function prospect(seed: number, clubId: string, year: number, slot: number, level: number, wanted?: Role): Starter {
  const h = (tag: string) => hash(seed, clubId, year, slot, tag);
  const role = wanted ?? ROLES[h('role') % ROLES.length];
  const name = FIRST[h('a') % FIRST.length] + LAST[h('b') % LAST.length] + ' ' + FAMILY[h('c') % FAMILY.length];
  const ovr = 28 + level * 4 + (h('ovr') % 8);
  return {
    uid: 'y' + year + '-' + (hash(clubId) % 100000) + '-' + slot,
    name,
    role,
    speed: 1 + ((h('speed') % 7) - 3) * 0.005,
    drain: 1 + ((h('drain') % 7) - 3) * 0.01,
    ovr,
    growth: GROWTH_SEASONS,
  };
}

/** Improve the club's growing players by one summer and decrement what is left of their growth. */
export function develop(side: ClubSide, roles?: Role[], assistant = 1): ClubSide {
  // A better assistant manager coaches the young: +1 rating a summer from level 3, +2 from level 5.
  const bonus = assistant >= 5 ? 2 : assistant >= 3 ? 1 : 0;
  const grow = (p: Starter): Starter => (p.growth ? { ...p, ovr: Math.min(99, ovrOf(p) + GROWTH_PER_SEASON + bonus), growth: p.growth - 1 } : p);
  return bestXI({ ...side, starters: side.starters.map(grow), bench: side.bench.map(grow) }, undefined, roles);
}

/**
 * Add this summer's prospects and release the weakest reserves above {@link MAX_SQUAD}.
 * A player is never released if he is the club's only one of his role.
 */
export function intake(
  side: ClubSide,
  seed: number,
  year: number,
  academyLevel: number,
  roles: Role[] = side.starters.map((p) => p.role),
  prospects = INTAKE_SIZE,
): ClubSide {
  const added = Array.from({ length: prospects }, (_, slot) => prospect(seed, side.id, year, slot, academyLevel));
  let squad = [...squadOf(side), ...added];
  const need = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const r of roles) need[r]++;
  // A club short in a role (a loan went home, a starter left) promotes an extra youngster to cover it.
  for (const role of Object.keys(need) as Role[])
    for (let k = 0; squad.filter((p) => p.role === role).length < need[role]; k++)
      squad.push(prospect(seed, side.id, year, INTAKE_SIZE + k, academyLevel, role));
  const starting = new Set(side.starters.map((p) => p.uid));
  while (squad.length > MAX_SQUAD) {
    const releasable = squad
      .filter((p) => !starting.has(p.uid) && squad.filter((q) => q.role === p.role).length > need[p.role])
      .sort((a, b) => ovrOf(a) - ovrOf(b))[0];
    if (!releasable) break;
    squad = squad.filter((p) => p !== releasable);
  }
  return bestXI(side, squad, roles);
}
