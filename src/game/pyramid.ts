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
 * National league pyramids: every country's divisions, their schedules, tables, promotion,
 * relegation and continental places.
 *
 * Idea: the imported roster lists players with a country, a division and a club. This module
 * groups them into one {@link Pyramid} per country, ranks the divisions into tiers by the mean
 * strength of their clubs (the roster does not say which division is the top flight, so this
 * is an assumption that the stronger division sits higher), and runs a whole season of league
 * matches that the player is not playing. Results come from a seeded Poisson goal model of
 * club strength, so a season is repeatable. The 3D match engine is only used for matches the
 * player plays or simulates in the managed league season.
 *
 * Read next: {@link buildPyramids}, {@link playSeason}, {@link promoteAndRelegate}.
 */

import { strength, type Member } from '../sim/clubs';
import { hash } from './condition';

/** A club as the pyramid sees it: identity, home division and strength (a mean player rating, 20 to 99). */
export interface PyramidClub {
  id: string;
  name: string;
  strength: number;
  /** A second team of a bigger club. Reserve sides may not be promoted into the top flight. */
  reserve?: boolean;
}

/** One division of one country. `tier` 1 is the top flight. */
export interface Division {
  name: string;
  tier: number;
  clubs: PyramidClub[];
}

/** All the divisions of one country, ordered by tier. */
export interface Pyramid {
  country: string;
  divisions: Division[];
}

/** A club needs at least this many players to enter a league. Shorter squads are listed as excluded. */
export const MIN_LEAGUE_SQUAD = 11;

/** Mean rating of a club's fourteen best players. */
function clubStrength(players: Member[]): number {
  const best = players
    .map(strength)
    .sort((a, b) => b - a)
    .slice(0, 14);
  return best.reduce((a, b) => a + b, 0) / best.length;
}

/**
 * Group a roster into one pyramid per country. Club ids match `selectSide`, so a club picked in the
 * pyramid is the same club the managed league season builds. Divisions with a single club are dropped:
 * a league needs rivals. Returns the pyramids and the names of clubs left out for short squads.
 */
export function buildPyramids(players: Member[]): { pyramids: Pyramid[]; excluded: string[] } {
  const clubs = new Map<string, Member[]>();
  for (const p of players) {
    const key = JSON.stringify([p[2], p[3], p[4]]);
    clubs.set(key, [...(clubs.get(key) ?? []), p]);
  }
  const byDivision = new Map<string, { country: string; name: string; clubs: PyramidClub[] }>();
  const excluded: string[] = [];
  for (const [key, squad] of clubs) {
    const [country, division, name] = JSON.parse(key) as [string, string, string];
    if (squad.length < MIN_LEAGUE_SQUAD) {
      excluded.push(name);
      continue;
    }
    const dk = JSON.stringify([country, division]);
    const d = byDivision.get(dk) ?? { country, name: division, clubs: [] };
    // The roster puts first-team players in slot 0; a side made only of other slots is a reserve team.
    d.clubs.push({ id: 'club-' + key, name, strength: clubStrength(squad), reserve: squad.every((p) => p[8][1] !== '0') });
    byDivision.set(dk, d);
  }
  const countries = new Map<string, Division[]>();
  for (const d of byDivision.values()) {
    if (d.clubs.length < 2) continue;
    d.clubs.sort((a, b) => b.strength - a.strength || a.id.localeCompare(b.id));
    countries.set(d.country, [...(countries.get(d.country) ?? []), { name: d.name, tier: 0, clubs: d.clubs }]);
  }
  const pyramids = [...countries].map(([country, divisions]): Pyramid => {
    const mean = (d: Division) => d.clubs.reduce((a, c) => a + c.strength, 0) / d.clubs.length;
    divisions.sort((a, b) => mean(b) - mean(a) || a.name.localeCompare(b.name));
    return { country, divisions: divisions.map((d, i) => ({ ...d, tier: i + 1 })) };
  });
  return { pyramids: pyramids.sort((a, b) => a.country.localeCompare(b.country)), excluded };
}

/** One scheduled match: club indices into the division's club list. */
export interface LeagueFixture {
  round: number;
  home: number;
  away: number;
}

/**
 * A double round-robin by the circle method: every club plays every other home and away, and
 * each round every club plays once (an odd number of clubs gives one a bye per round).
 * The second half repeats the first with venues swapped.
 */
export function roundRobin(clubCount: number): LeagueFixture[] {
  const n = clubCount % 2 ? clubCount + 1 : clubCount; // n - 1 is the bye slot when odd
  const ring = Array.from({ length: n }, (_, i) => i);
  const first: LeagueFixture[] = [];
  for (let round = 0; round < n - 1; round++) {
    for (let i = 0; i < n / 2; i++) {
      const a = ring[i],
        b = ring[n - 1 - i];
      if (a >= clubCount || b >= clubCount) continue;
      // Alternate venues so no club gets a long home or away streak.
      first.push(round % 2 === 0 ? { round, home: a, away: b } : { round, home: b, away: a });
    }
    ring.splice(1, 0, ring.pop()!);
  }
  const second = first.map((f) => ({ round: f.round + n - 1, home: f.away, away: f.home }));
  return [...first, ...second];
}

/** Goals for each side from a seeded Poisson model: stronger clubs and the home side expect more. */
export function simulateScore(seed: number, home: number, away: number): [number, number] {
  const lambda = (mine: number, theirs: number, edge: number) => 1.3 * edge * Math.exp((mine - theirs) / 28);
  const draw = (lambda_: number, tag: string) => {
    // Knuth's method driven by hashed uniforms; the hash makes every draw repeatable.
    const limit = Math.exp(-lambda_);
    let k = 0,
      p = 1;
    do {
      k++;
      p *= (hash(seed, tag, k) % 100000) / 100000 || 1e-5;
    } while (p > limit && k < 12);
    return k - 1;
  };
  return [draw(lambda(home, away, 1.12), 'h'), draw(lambda(away, home, 0.9), 'a')];
}

/** One line of a league table. */
export interface TableRow {
  id: string;
  name: string;
  p: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}

/** Play a division's whole season. Returns the final table, best first (points, goal difference, goals, then id). */
export function playDivision(division: Division, seed: number): TableRow[] {
  const rows: TableRow[] = division.clubs.map((c) => ({ id: c.id, name: c.name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }));
  roundRobin(division.clubs.length).forEach((f, i) => {
    const [h, a] = [division.clubs[f.home], division.clubs[f.away]];
    const [gh, ga] = simulateScore(hash(seed, division.name, i), h.strength, a.strength);
    for (const [row, gf, gAgainst] of [
      [rows[f.home], gh, ga],
      [rows[f.away], ga, gh],
    ] as const) {
      row.p++;
      row.gf += gf;
      row.ga += gAgainst;
      if (gf > gAgainst) (row.w++, (row.pts += 3));
      else if (gf === gAgainst) (row.d++, row.pts++);
      else row.l++;
    }
  });
  return rows.sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.id.localeCompare(b.id));
}

/** Automatic promotion places between the top two tiers where a country differs from the usual two (before any playoff). */
export const AUTOMATIC_SLOTS: Readonly<Record<string, number>> = { Belgium: 1, Netherlands: 1, Turkey: 3 };

/**
 * Clubs that go up and down between two neighbouring tiers: two (or the country's own number, see
 * {@link AUTOMATIC_SLOTS}), or fewer when a division is tiny.
 */
export const movers = (upper: Division, lower: Division, country?: string): number =>
  Math.min((country && AUTOMATIC_SLOTS[country]) || 2, Math.floor(upper.clubs.length / 4), Math.floor(lower.clubs.length / 4));

/** Places in continental competition for the top flight: one in five clubs, at least 1 and at most 4. */
export const continentalPlaces = (topFlightSize: number): number => Math.max(1, Math.min(4, Math.round(topFlightSize / 5)));

/** What a season did to a country. */
export interface CountrySeason {
  country: string;
  tables: Record<string, TableRow[]>;
  champion: string;
  continental: string[];
  promoted: { club: string; from: number; to: number }[];
  relegated: { club: string; from: number; to: number }[];
}

/** Countries whose second tier ends with a playoff for one more promotion place, as in real football. */
export const PLAYOFF_COUNTRIES: ReadonlySet<string> = new Set(['England', 'Spain', 'Italy', 'Netherlands']);
/** Clubs in a promotion playoff: the four that finish just below the automatic places. */
export const PLAYOFF_SIZE = 4;

/** Whether this pyramid settles one top-flight place by playoff. */
export const hasPlayoff = (p: Pyramid): boolean => PLAYOFF_COUNTRIES.has(p.country) && p.divisions.length > 1 && p.divisions[1].clubs.length >= 8;

/**
 * A tie over one or two legs, `a` at home first. Level on aggregate goes to a repeatable coin that
 * favours `a` slightly, so list the club that deserves the benefit of the doubt first.
 */
export function meetOver(a: PyramidClub, b: PyramidClub, seed: number, tag: string, legs: number): PyramidClub {
  let ga = 0,
    gb = 0;
  for (let leg = 0; leg < legs; leg++) {
    const home = leg === 0 ? a : b;
    const away = leg === 0 ? b : a;
    const [h, w] = simulateScore(hash(seed, tag, leg), home.strength, away.strength);
    if (home === a) ((ga += h), (gb += w));
    else ((gb += h), (ga += w));
  }
  if (ga !== gb) return ga > gb ? a : b;
  return hash(seed, tag, 'coin') % 100 < 55 ? a : b;
}

/** Countries where the club just above the drop plays the third-placed club of the tier below for a top-flight place. */
export const RELEGATION_PLAYOFF_COUNTRIES: ReadonlySet<string> = new Set(['Germany', 'France']);
export const hasRelegationPlayoff = (p: Pyramid): boolean =>
  RELEGATION_PLAYOFF_COUNTRIES.has(p.country) && p.divisions.length > 1 && p.divisions[0].clubs.length >= 8 && p.divisions[1].clubs.length >= 8;

/**
 * Promotion playoff between four clubs listed best first: 1st v 4th and 2nd v 3rd over two legs,
 * then a final at the better seed's ground. Ties go to a repeatable coin weighted to the better seed.
 */
export function playoff(clubs: PyramidClub[], seed: number): PyramidClub {
  const meet = (a: PyramidClub, b: PyramidClub, tag: string, legs: number) => meetOver(a, b, seed, tag, legs);
  const [s1, s2, s3, s4] = clubs;
  const first = meet(s1, s4, 'sf1', 2);
  const second = meet(s2, s3, 'sf2', 2);
  const [high, low] = clubs.indexOf(first) < clubs.indexOf(second) ? [first, second] : [second, first];
  return meet(high, low, 'final', 1);
}

/**
 * Apply promotion and relegation to a pyramid after its tables are known. The bottom clubs of
 * each tier swap with the top clubs of the tier below, so every division keeps its size.
 * Returns a new pyramid; inputs are not changed.
 */
export function promoteAndRelegate(
  pyramid: Pyramid,
  tables: Record<string, TableRow[]>,
  seed = 0,
): { pyramid: Pyramid; promoted: CountrySeason['promoted']; relegated: CountrySeason['relegated'] } {
  const order = pyramid.divisions.map((d) => tables[d.name].map((r) => d.clubs.find((c) => c.id === r.id)!));
  // k[t] clubs swap between tier t and tier t + 1 (0-based), decided before anything moves.
  const automatic = pyramid.divisions.slice(0, -1).map((d, t) => movers(d, pyramid.divisions[t + 1], t === 0 ? pyramid.country : undefined));
  // A reserve-heavy second tier must not promote a side that is simultaneously being relegated.
  const secondTierEligible = (pyramid.divisions.length > 1 ? order[1].slice(0, order[1].length - (automatic[1] ?? 0)) : []).filter((c) => !c.reserve);
  if (automatic.length) automatic[0] = Math.min(automatic[0], secondTierEligible.length);
  const playoffAvailable = hasPlayoff(pyramid) && secondTierEligible.length >= automatic[0] + PLAYOFF_SIZE;
  const k = automatic.map((n, t) => n + (t === 0 && playoffAvailable ? 1 : 0));
  const promoted: CountrySeason['promoted'] = [],
    relegated: CountrySeason['relegated'] = [];
  // Promotion goes to the best clubs of the lower tier that are allowed in: reserve sides cannot enter the top flight.
  const ups = k.map((n, t) => {
    const eligible = t === 0 ? secondTierEligible : order[t + 1];
    if (t === 0 && playoffAvailable)
      return [...eligible.slice(0, n - 1), playoff(eligible.slice(n - 1, n - 1 + PLAYOFF_SIZE), hash(seed, pyramid.country, 'playoff'))];
    return eligible.slice(0, n);
  });
  const downs = k.map((n, t) => order[t].slice(order[t].length - n));
  // Relegation playoff: the club just above the drop meets the best eligible club left below the promotion places.
  if (hasRelegationPlayoff(pyramid)) {
    const defender = order[0][order[0].length - k[0] - 1];
    const challenger = secondTierEligible.find((c) => !ups[0].includes(c));
    if (defender && challenger && meetOver(defender, challenger, hash(seed, pyramid.country, 'relegation'), 'tie', 2) === challenger) {
      ups[0] = [...ups[0], challenger];
      downs[0] = [defender, ...downs[0]];
    }
  }
  const next = order.map((clubs, t) => {
    const leaving = new Set([...(t > 0 ? ups[t - 1] : []), ...(t < k.length ? downs[t] : [])].map((c) => c.id));
    return [...clubs.filter((c) => !leaving.has(c.id)), ...(t < k.length ? ups[t] : []), ...(t > 0 ? downs[t - 1] : [])];
  });
  k.forEach((_, t) => {
    ups[t].forEach((c) => promoted.push({ club: c.name, from: t + 2, to: t + 1 }));
    downs[t].forEach((c) => relegated.push({ club: c.name, from: t + 1, to: t + 2 }));
  });
  return { pyramid: { ...pyramid, divisions: pyramid.divisions.map((d, i) => ({ ...d, clubs: next[i] })) }, promoted, relegated };
}

/**
 * Play one season for a country and move clubs between tiers. A bug-prone detail: a club in a
 * middle tier can be relegated from above and promoted from below in the same summer, so
 * movements are computed from the final tables of all tiers before anything changes.
 */
export function playSeason(pyramid: Pyramid, seed: number): { season: CountrySeason; pyramid: Pyramid } {
  const tables: Record<string, TableRow[]> = {};
  for (const d of pyramid.divisions) tables[d.name] = playDivision(d, hash(seed, pyramid.country));
  const top = pyramid.divisions[0];
  const { pyramid: after, promoted, relegated } = promoteAndRelegate(pyramid, tables, seed);
  const first = tables[top.name];
  return {
    season: {
      country: pyramid.country,
      tables,
      champion: first[0].name,
      continental: first.slice(0, continentalPlaces(first.length)).map((r) => r.name),
      promoted,
      relegated,
    },
    pyramid: after,
  };
}

const PLACES = [
  'North',
  'South',
  'East',
  'West',
  'Upper',
  'Lower',
  'Old',
  'New',
  'Fair',
  'Green',
  'Stone',
  'River',
  'Lake',
  'Hill',
  'Oak',
  'Silver',
  'Iron',
  'Amber',
  'Cedar',
  'Harbour',
];
const TOWNS = ['bridge', 'field', 'ford', 'haven', 'mouth', 'port', 'ton', 'vale', 'wick', 'brook', 'gate', 'moor'];
const SUFFIXES = ['United', 'Athletic', 'Rovers', 'Town', 'City', 'Wanderers', 'Albion', 'Rangers'];

/**
 * Add invented lower divisions below a country's real ones, so the pyramid reaches four levels.
 * Each new tier has the same number of clubs as the lowest real division, with a mean strength
 * `step` points below the tier above. Names and strengths come from a hash of the seed, so
 * the same seed always gives the same clubs. The clubs are fictional and have no squads: they
 * take part in leagues, promotion and relegation by strength only.
 *
 * @param tiers total number of tiers wanted; extra tiers are generated until it is reached
 */
export function withGeneratedTiers(pyramid: Pyramid, seed: number, tiers = 4, step = 5): Pyramid {
  const divisions = [...pyramid.divisions];
  while (divisions.length < tiers) {
    const above = divisions[divisions.length - 1];
    const tier = divisions.length + 1;
    const size = above.clubs.length - (above.clubs.length % 2);
    const mean = above.clubs.reduce((a, c) => a + c.strength, 0) / above.clubs.length - step;
    const names = new Set(divisions.flatMap((d) => d.clubs.map((c) => c.name)));
    const clubs: PyramidClub[] = Array.from({ length: size }, (_, i) => {
      const h = (tag: string) => hash(seed, pyramid.country, tier, i, tag);
      let name = PLACES[h('p') % PLACES.length] + TOWNS[h('t') % TOWNS.length] + ' ' + SUFFIXES[h('s') % SUFFIXES.length];
      // Names must be unique inside a country; the tier and club number break any clash.
      if (names.has(name)) name += ' ' + tier + '.' + (i + 1);
      names.add(name);
      // Spread strengths evenly around the mean with a small repeatable wobble.
      const spread = (i / Math.max(1, size - 1) - 0.5) * 8 + ((h('w') % 7) - 3) * 0.3;
      return { id: 'gen-' + pyramid.country + '-' + tier + '-' + i, name, strength: Math.max(20, Math.round((mean - spread) * 10) / 10) };
    }).sort((a, b) => b.strength - a.strength);
    divisions.push({ name: pyramid.country + ' Division ' + tier, tier, clubs });
  }
  return { ...pyramid, divisions };
}
