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
 * The managed club's youth ladder: seven age groups from under-9 to under-21.
 *
 * Idea: a child joins the under-9s and moves up one group every summer, so a player spends
 * six years on the ladder before the under-21s graduate to the first team (or are released
 * if they never became good enough). Each child has a hidden `potential`, the rating he would
 * reach at 21. His rating on the ladder rises in a straight line towards it. A better
 * academy brings in children with higher potential and more of them; better training
 * facilities lift the potential a player actually reaches. The names are invented, so no real
 * person's data is involved. Everything is repeatable from the season seed.
 *
 * Read next: {@link advanceYouth}, {@link youthOvr}.
 */

import { hash } from './condition';
import { prospect } from './academy';
import type { Starter } from '../sim/clubs';

/** Age groups from the youngest, labelled by {@link ageLabel}. */
export const BANDS = 7;
/** Rating of a child entering the under-9s. */
export const START_RATING = 15;
/** Children kept on the ladder in total; the weakest of the youngest are turned away above this. */
export const MAX_YOUTH = 42;
/** The lowest rating at which an under-21 graduates to the first team; below it he is released. */
export const GRADUATE_MIN = 38;

/** A child on the ladder. `potential` is the rating he would reach at 21 before training. */
export interface Youth {
  uid: string;
  name: string;
  role: Starter['role'];
  potential: number;
  /** 0 is the under-9s, 6 the under-21s. */
  band: number;
}

/** "U9", "U11", ... "U21". */
export const ageLabel = (band: number): string => 'U' + (9 + 2 * band);

/** Potential points added when a player graduates: 0 at training level 1 up to 4 at level 5. */
export const trainingBonus = (level: number): number => Math.max(0, Math.min(4, level - 1));

/** The rating of a child now: a straight line from {@link START_RATING} up to his potential at 21. */
export function youthOvr(y: Youth, training = 1): number {
  const target = Math.min(99, y.potential + trainingBonus(training));
  return Math.round(START_RATING + ((target - START_RATING) * y.band) / (BANDS - 1));
}

function child(seed: number, clubId: string, year: number, slot: number, academy: number, band: number, region = 0): Youth {
  const p = prospect(seed, clubId, year, slot, academy);
  const potential = Math.max(20, Math.min(95, 42 + academy * 3 + region + (hash(seed, clubId, year, slot, 'pot') % 28)));
  // The uid is unique per club, year and slot; the year here is when the child joined, not now.
  return { uid: 'u' + p.uid, name: p.name, role: p.role, potential, band };
}

/** Children each academy takes in every summer: two, plus one more at levels 3 and 5. */
export const intakeSize = (academy: number): number => 2 + (academy >= 3 ? 1 : 0) + (academy >= 5 ? 1 : 0);

/** A full ladder for a club that has none yet: three children in every age group. */
export function initialYouth(seed: number, clubId: string, year: number, academy: number, region = 0): Youth[] {
  const out: Youth[] = [];
  for (let band = 0; band < BANDS; band++)
    for (let slot = 0; slot < 3; slot++) out.push(child(seed, clubId, year - band, 100 + band * 3 + slot, academy, band, region));
  return out;
}

/** Turn an under-21 into a first-team player on a three-year deal. */
export function graduate(y: Youth, training: number): Starter {
  const base = prospect(0, y.uid, 0, 0, 1);
  const current = youthOvr({ ...y, band: BANDS - 1 }, training);
  return {
    uid: y.uid,
    name: y.name,
    role: y.role,
    speed: base.speed,
    drain: base.drain,
    age: 21,
    current,
    potential: Math.max(current, Math.min(99, y.potential + trainingBonus(training))),
    ovr: current,
    years: 3,
  };
}

/**
 * One summer on the ladder. Everyone moves up a group; the under-21s graduate if they reached
 * {@link GRADUATE_MIN} (otherwise they leave); a new under-9 intake arrives, and the ladder is
 * trimmed to {@link MAX_YOUTH}. Returns the new ladder, the graduates and those released.
 */
export function advanceYouth(
  ladder: Youth[],
  seed: number,
  clubId: string,
  year: number,
  academy: number,
  training: number,
  region = 0,
): { youth: Youth[]; graduates: Starter[]; released: Youth[] } {
  const graduates: Starter[] = [];
  const released: Youth[] = [];
  const staying: Youth[] = [];
  for (const y of ladder) {
    if (y.band < BANDS - 1) staying.push({ ...y, band: y.band + 1 });
    else if (youthOvr(y, training) >= GRADUATE_MIN) graduates.push(graduate(y, training));
    else released.push(y);
  }
  const arrivals = Array.from({ length: intakeSize(academy) }, (_, slot) => child(seed, clubId, year, slot, academy, 0, region));
  let next = [...staying, ...arrivals];
  while (next.length > MAX_YOUTH) {
    const weakest = [...next].filter((y) => y.band === 0).sort((a, b) => a.potential - b.potential || a.uid.localeCompare(b.uid))[0];
    if (!weakest) break;
    next = next.filter((y) => y !== weakest);
  }
  return { youth: next, graduates, released };
}

/** Validate a stored ladder against the uids already in use. Throws on anything a valid game could not produce. */
export function validateYouth(value: unknown, taken: ReadonlySet<string>): Youth[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_YOUTH + 8) throw Error('Invalid youth');
  const seen = new Set<string>();
  for (const y of value as Youth[]) {
    if (
      !y ||
      typeof y.uid !== 'string' ||
      !y.uid ||
      y.uid.length > 64 ||
      taken.has(y.uid) ||
      seen.has(y.uid) ||
      typeof y.name !== 'string' ||
      !y.name ||
      y.name.length > 80 ||
      !['GK', 'DEF', 'MID', 'FWD'].includes(y.role) ||
      !Number.isInteger(y.potential) ||
      y.potential < 1 ||
      y.potential > 99 ||
      !Number.isInteger(y.band) ||
      y.band < 0 ||
      y.band >= BANDS
    )
      throw Error('Invalid youth');
    seen.add(y.uid);
  }
  return value as Youth[];
}
