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
 * Every summer the academy delivers young prospects. Their weekly development is handled
 * in playerProgression.ts. Fictional names and initial abilities come from a repeatable hash
 * of the club, season and slot. The intake maintains legal role cover and registration limits.
 *
 * Read next: {@link intake}.
 */

import type { ClubSide, Starter } from '../sim/clubs';
import { hash } from './condition';
import { withClubTier } from './playerAbility';
import { limitSquad, bestXI, MIN_SQUAD, squadOf } from './market';
import type { Role } from '../sim/config';

/** Prospects each academy delivers every summer. */
export const INTAKE_SIZE = 2;
/** Clubs release their weakest reserves above this squad size. */
export { MAX_SQUAD_SIZE as MAX_SQUAD } from './market';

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
    uid: 'y' + year + '-' + hash(clubId) + '-' + slot,
    name,
    role,
    speed: 1 + ((h('speed') % 7) - 3) * 0.005,
    drain: 1 + ((h('drain') % 7) - 3) * 0.01,
    age: 16 + (h('age') % 3),
    current: ovr,
    potential: Math.min(99, ovr + 12 + level + (h('potential') % 8)),
    ovr,
  };
}

/**
 * Add this summer's prospects and return the weakest players released above the squad limit.
 * A player is never released if he is the club's only one of his role.
 */
export function intake(
  side: ClubSide,
  seed: number,
  year: number,
  academyLevel: number,
  roles: Role[] = side.starters.map((p) => p.role),
  prospects = INTAKE_SIZE,
): { side: ClubSide; released: Starter[] } {
  const added = Array.from({ length: prospects }, (_, slot) => prospect(seed, side.id, year, slot, academyLevel));
  const squad = [...squadOf(side), ...added];
  const need = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const r of roles) need[r]++;
  // A club short in a role (a loan went home, a starter left) promotes an extra youngster to cover it.
  let slot = prospects;
  for (const role of Object.keys(need) as Role[])
    while (squad.filter((p) => p.role === role).length < need[role]) squad.push(prospect(seed, side.id, year, slot++, academyLevel, role));
  while (squad.length < MIN_SQUAD) squad.push(prospect(seed, side.id, year, slot++, academyLevel));
  return limitSquad(withClubTier(bestXI(side, squad, roles), side.leagueTier ?? 1));
}
