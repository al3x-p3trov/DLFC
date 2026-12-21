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
 * The managed club's academy: up to seven age-group teams, U9 to U21, each two birth years wide.
 *
 * Not every club runs all seven. A club's size and its academy staff level decide how many teams
 * it has ({@link academyTeams}); the oldest teams come first, so a small club may have only an
 * U21 side and a club with none has no academy at all. Children arrive in the youngest team the
 * club runs and move up when they grow out of an age group, or sooner when the manager promotes
 * them. Promotion to the U19s, the U21s or the first team needs the player to be at least
 * {@link MIN_PROMOTE_AGE}. At {@link GRADUATE_AGE} a player either joins the first team (if he
 * reached {@link GRADUATE_MIN}) or leaves.
 *
 * Each child has a hidden `potential`, the rating he would reach at 21; his rating rises in a straight
 * line with age. A better academy brings in more children with higher potential, and better
 * training facilities lift the potential a player reaches. The names are invented. Everything is
 * repeatable from the season seed.
 *
 * Read next: {@link advanceYouth}, {@link youthOvr}.
 */

import { hash } from './condition';
import { prospect } from './academy';
import type { ClubSide, Starter } from '../sim/clubs';

/** Age-group teams from the youngest, labelled by {@link ageLabel}. */
export const BANDS = 7;
/** Rating of a child aged {@link FIRST_AGE}. */
export const START_RATING = 15;
/** The age at which the rating line starts. */
export const FIRST_AGE = 7;
/** Players in the academy in total; the weakest of the youngest are turned away above this. */
export const MAX_YOUTH = 160;
/** The lowest rating at which a graduate joins the first team; below it he is released. */
export const GRADUATE_MIN = 38;
/** The youngest a player can be promoted to the U19s, the U21s or the first team. */
export const MIN_PROMOTE_AGE = 14;
/** Age at which a player leaves the academy. */
export const GRADUATE_AGE = 21;

/** A child in the academy. `potential` is the rating he would reach at 21 before training. */
export interface Youth {
  uid: string;
  name: string;
  role: Starter['role'];
  potential: number;
  /** The team he plays in: 0 is the under-9s, 6 the under-21s. */
  band: number;
  /** His age in years. */
  age: number;
  /** The first-team player who mentors him: his potential grows a little each summer. */
  mentor?: string;
  /** True while he is out on loan: he gains game time and comes back better after the summer. */
  loan?: boolean;
}

/** Youngsters one club can send out on loan at the same time. */
export const MAX_YOUTH_LOANS = 3;
/** Mentoring relationships a club can run at the same time. */
export const MAX_MENTORS = 3;
/** Youngest age for a youth loan. */
export const MIN_LOAN_AGE = 16;

/** "U9", "U11", ... "U21". */
export const ageLabel = (band: number): string => 'U' + (9 + 2 * band);

/** The oldest player an age-group team holds without a promotion: 8 for the U9s up to 20 for the U21s. */
export const maxAgeOf = (band: number): number => 8 + 2 * band;

/** The team a player of this age belongs in. */
export const naturalBand = (age: number): number => Math.max(0, Math.min(BANDS - 1, Math.ceil((age - 8) / 2)));

/** The teams a club with `teams` age groups runs, from the youngest to the oldest (the oldest are kept first). */
export const activeBands = (teams: number): number[] =>
  Array.from({ length: Math.max(0, Math.min(BANDS, teams)) }, (_, i) => BANDS - Math.max(0, Math.min(BANDS, teams)) + i);

/** Potential points added when a player graduates: 0 at training level 1 up to 4 at level 5. */
export const trainingBonus = (level: number): number => Math.max(0, Math.min(4, level - 1));

/** The rating of a child now: a straight line from {@link START_RATING} at seven up to his potential at 21. */
export function youthOvr(y: Youth, training = 1): number {
  const target = Math.min(99, y.potential + trainingBonus(training));
  const progress = Math.max(0, Math.min(1, (y.age - FIRST_AGE) / (GRADUATE_AGE - FIRST_AGE)));
  return Math.round(START_RATING + (target - START_RATING) * progress);
}

/** Age teams a club of this standing runs before its academy staff are counted. */
function baseTeams(side: ClubSide, league: readonly ClubSide[]): number {
  const power = (x: ClubSide) => {
    const best = x.starters.map((p) => p.ovr ?? 0);
    return best.reduce((a, b) => a + b, 0) / Math.max(1, best.length);
  };
  const mine = power(side);
  const stronger = league.filter((x) => x.id !== side.id && power(x) > mine).length;
  const rank = stronger / Math.max(1, league.length);
  const tier = side.leagueTier ?? 1;
  if (tier <= 1) return rank < 0.3 ? 5 : rank < 0.7 ? 3 : 2;
  if (tier === 2) return rank < 0.3 ? 3 : 1;
  if (tier === 3) return rank < 0.2 ? 1 : 0;
  return 0;
}

/**
 * How many age-group teams a club runs: its standing in its league sets a base (the biggest clubs
 * five, mid-table top-flight clubs three, small clubs none), and each academy level above 1 opens
 * one more team, up to all seven.
 */
export function academyTeams(side: ClubSide, league: readonly ClubSide[], level: number): number {
  return Math.max(0, Math.min(BANDS, baseTeams(side, league) + Math.max(0, level - 1)));
}

/** Players one birth year brings in for each academy level: 7 at level 1 up to 11 at level 5. */
export const intakeSize = (academy: number): number => 6 + Math.max(1, Math.min(5, academy));

/** Prospects a computer club adds to its reserves each summer, by how many teams its academy runs. */
export const reserveIntake = (teams: number): number => (teams >= 5 ? 3 : teams >= 1 ? 2 : 1);

function child(seed: number, clubId: string, year: number, slot: number, academy: number, band: number, age: number, region = 0): Youth {
  const p = prospect(seed, clubId, year, slot, academy);
  const potential = Math.max(20, Math.min(95, 42 + academy * 3 + region + (hash(seed, clubId, year, slot, 'pot') % 28)));
  // The uid is unique per club, year and slot; the year here is when the child joined, not now.
  return { uid: 'u' + p.uid, name: p.name, role: p.role, potential, band, age };
}

/** Two birth years of children for one team: the younger and the older year. */
function fillTeam(seed: number, clubId: string, year: number, academy: number, band: number, region: number): Youth[] {
  const out: Youth[] = [];
  const size = intakeSize(academy);
  for (let year2 = 0; year2 < 2; year2++)
    for (let i = 0; i < size; i++)
      out.push(child(seed, clubId, year - band - year2, 100 + band * 40 + year2 * 20 + i, academy, band, maxAgeOf(band) - 1 + year2, region));
  return out;
}

/** A full academy for a club that has none yet: two birth years in each of its teams. */
export function initialYouth(seed: number, clubId: string, year: number, academy: number, region = 0, teams = BANDS): Youth[] {
  return activeBands(teams).flatMap((band) => fillTeam(seed, clubId, year, academy, band, region));
}

/** Turn a player who leaves the academy into a first-team player on a three-year deal. */
export function graduate(y: Youth, training: number): Starter {
  const base = prospect(0, y.uid, 0, 0, 1);
  const current = youthOvr(y, training);
  return {
    uid: y.uid,
    name: y.name,
    role: y.role,
    speed: base.speed,
    drain: base.drain,
    age: y.age,
    current,
    potential: Math.max(current, Math.min(99, y.potential + trainingBonus(training))),
    ovr: current,
    years: 3,
  };
}

/**
 * One summer in the academy. Everyone is a year older and moves up when he outgrows his team; players
 * who reach {@link GRADUATE_AGE} join the first team if they reached {@link GRADUATE_MIN} (otherwise they
 * leave); a new cohort arrives in the youngest team; any team that has just opened (or was emptied)
 * is filled; and the academy is trimmed to {@link MAX_YOUTH}. Returns the new academy, the graduates and
 * those released.
 */
export function advanceYouth(
  ladder: Youth[],
  seed: number,
  clubId: string,
  year: number,
  academy: number,
  training: number,
  region = 0,
  teams = BANDS,
  mentors: ReadonlyMap<string, number> = new Map(),
): { youth: Youth[]; graduates: Starter[]; released: Youth[] } {
  const graduates: Starter[] = [];
  const released: Youth[] = [];
  const bands = activeBands(teams);
  const lowest = bands[0] ?? BANDS;
  const staying: Youth[] = [];
  for (const y of ladder) {
    const m = y.mentor === undefined ? undefined : mentors.get(y.mentor);
    const growth = (y.loan ? 2 : 0) + (m === undefined ? 0 : m >= 75 ? 2 : 1);
    const { loan: _loan, ...rest } = y;
    void _loan;
    const older: Youth = { ...rest, age: y.age + 1, potential: Math.min(99, y.potential + growth), ...(m === undefined ? { mentor: undefined } : {}) };
    if (older.mentor === undefined) delete older.mentor;
    if (older.age >= GRADUATE_AGE) {
      if (youthOvr(older, training) >= GRADUATE_MIN) graduates.push(graduate(older, training));
      else released.push(y);
    } else if (!bands.length) released.push(y);
    else staying.push({ ...older, band: Math.max(older.band, naturalBand(older.age), lowest) });
  }
  let next = staying;
  if (bands.length) {
    const size = intakeSize(academy);
    const arrivals = Array.from({ length: size }, (_, slot) => child(seed, clubId, year, slot, academy, lowest, maxAgeOf(lowest) - 1, region));
    next = [...next, ...arrivals];
    for (const band of bands) if (!next.some((y) => y.band === band)) next = [...next, ...fillTeam(seed, clubId, year, academy, band, region)];
  }
  while (next.length > MAX_YOUTH) {
    const weakest = [...next].filter((y) => y.band === lowest).sort((a, b) => a.potential - b.potential || a.uid.localeCompare(b.uid))[0];
    if (!weakest) break;
    next = next.filter((y) => y !== weakest);
  }
  return { youth: next, graduates, released };
}

/** The reason a player cannot move up, or undefined if he can. */
function promotionBlock(y: Youth, toFirstTeam: boolean): string | undefined {
  const target = toFirstTeam ? undefined : y.band + 1;
  if (!toFirstTeam && target! > BANDS - 1) return y.name + ' is already in the oldest team. Promote him to the first team instead.';
  if ((toFirstTeam || target! >= BANDS - 2) && y.age < MIN_PROMOTE_AGE)
    return (
      y.name + ' is ' + y.age + '. A player must be at least ' + MIN_PROMOTE_AGE + ' to join the ' + (toFirstTeam ? 'first team' : ageLabel(target!)) + '.'
    );
  return undefined;
}

/** Move a player into the next age-group team up. The ladder keeps its order. */
export function promoteYouth(ladder: readonly Youth[], uid: string): { ok: true; youth: Youth[]; message: string } | { ok: false; reason: string } {
  const y = ladder.find((x) => x.uid === uid);
  if (!y) return { ok: false, reason: 'He is not in your academy.' };
  const block = promotionBlock(y, false);
  if (block) return { ok: false, reason: block };
  return { ok: true, youth: ladder.map((x) => (x === y ? { ...x, band: x.band + 1 } : x)), message: y.name + ' moves up to the ' + ageLabel(y.band + 1) + '.' };
}

/** Take a player into the first team on a three-year deal. */
export function promoteFirstTeam(
  ladder: readonly Youth[],
  uid: string,
  training: number,
): { ok: true; youth: Youth[]; player: Starter; message: string } | { ok: false; reason: string } {
  const y = ladder.find((x) => x.uid === uid);
  if (!y) return { ok: false, reason: 'He is not in your academy.' };
  const block = promotionBlock(y, true);
  if (block) return { ok: false, reason: block };
  return { ok: true, youth: ladder.filter((x) => x !== y), player: graduate(y, training), message: y.name + ' joins the first team.' };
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
      y.band >= BANDS ||
      !Number.isInteger(y.age) ||
      y.age < FIRST_AGE ||
      y.age >= GRADUATE_AGE ||
      (y.mentor !== undefined && (typeof y.mentor !== 'string' || !y.mentor || y.mentor.length > 64)) ||
      (y.loan !== undefined && typeof y.loan !== 'boolean')
    )
      throw Error('Invalid youth');
    seen.add(y.uid);
  }
  return value as Youth[];
}
