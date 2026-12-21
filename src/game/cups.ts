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
 * Knockout competitions: domestic cups and the continental cup.
 *
 * Idea: one bracket builder serves both. The strongest clubs are seeded and given first-round
 * byes when the field is not a power of two (as in real cups), then each round pairs the
 * remaining clubs. A tie is one match, or two legs for the continental cup; a draw after
 * normal play goes to a penalty shootout. Results use the same repeatable scoring model as the
 * leagues, so a competition is a pure function of its clubs and seed.
 *
 * Read next: {@link knockout}, {@link worldSeason}.
 */

import { hash } from './condition';
import { drawGroups } from './groups';
import { playDivision, playSeason, simulateScore, type CountrySeason, type Pyramid, type PyramidClub, type TableRow } from './pyramid';

/** One tie. `score` is the aggregate over the legs; `pens` is set when a shootout decided it. */
export interface Tie {
  a: string;
  b: string;
  score: [number, number];
  pens?: [number, number];
  winner: string;
}

/** A finished knockout competition. `rounds[0]` is the first played round; byes are not ties. */
export interface Cup {
  rounds: Tie[][];
  winner: string;
  /** Clubs that skipped the first round. */
  byes: string[];
}

/** Largest power of two not above n. */
const floorPow2 = (n: number) => 2 ** Math.floor(Math.log2(n));

/**
 * Penalty shootout: five kicks each then sudden death. A club's chance on each kick is 75%,
 * nudged by up to 4 points by the rating gap, because shootouts are mostly luck.
 */
export function shootout(seed: number, a: number, b: number): [number, number] {
  const chance = (mine: number, theirs: number) => 0.75 + Math.max(-4, Math.min(4, (mine - theirs) / 10)) / 100;
  const kick = (tag: string, k: number, p: number) => (hash(seed, tag, k) % 10000) / 10000 < p;
  const goals: [number, number] = [0, 0];
  for (let k = 0; k < 5; k++) {
    if (kick('a', k, chance(a, b))) goals[0]++;
    if (kick('b', k, chance(b, a))) goals[1]++;
  }
  // Sudden death: repeat pairs of kicks until one side scores and the other misses.
  for (let k = 5; goals[0] === goals[1] && k < 60; k++) {
    const x = kick('a', k, chance(a, b)),
      y = kick('b', k, chance(b, a));
    if (x) goals[0]++;
    if (y) goals[1]++;
  }
  // After sixty rounds the stronger club is awarded it, which keeps the function total.
  if (goals[0] === goals[1]) goals[a >= b ? 0 : 1]++;
  return goals;
}

function playTie(x: PyramidClub, y: PyramidClub, seed: number, twoLegs: boolean): Tie {
  const first = simulateScore(hash(seed, 'leg1'), x.strength, y.strength);
  const total: [number, number] = [first[0], first[1]];
  if (twoLegs) {
    const back = simulateScore(hash(seed, 'leg2'), y.strength, x.strength);
    total[0] += back[1];
    total[1] += back[0];
  }
  if (total[0] !== total[1]) return { a: x.id, b: y.id, score: total, winner: total[0] > total[1] ? x.id : y.id };
  const pens = shootout(hash(seed, 'pens'), x.strength, y.strength);
  return { a: x.id, b: y.id, score: total, pens, winner: pens[0] > pens[1] ? x.id : y.id };
}

/**
 * Run a knockout cup. Seeds: clubs sorted by strength; the strongest get byes, and in each round
 * the best remaining seed meets the worst. Needs at least two clubs.
 */
export function knockout(clubs: PyramidClub[], seed: number, twoLegs = false): Cup {
  if (clubs.length < 2) throw Error('A cup needs at least two clubs.');
  const seeded = [...clubs].sort((a, b) => b.strength - a.strength || a.id.localeCompare(b.id));
  const target = floorPow2(seeded.length);
  const extra = seeded.length - target; // clubs that must be knocked out to reach a power of two
  const byes = extra === 0 ? [] : seeded.slice(0, seeded.length - 2 * extra);
  const byById = new Map(seeded.map((c) => [c.id, c]));
  const rounds: Tie[][] = [];
  let alive = seeded;
  let playing = extra === 0 ? seeded : seeded.slice(seeded.length - 2 * extra);
  let waiting = extra === 0 ? [] : byes;
  for (let r = 0; ; r++) {
    const ties: Tie[] = [];
    for (let i = 0; i < playing.length / 2; i++) ties.push(playTie(playing[i], playing[playing.length - 1 - i], hash(seed, r, i), twoLegs));
    rounds.push(ties);
    alive = [...waiting, ...ties.map((t) => byById.get(t.winner)!)].sort((a, b) => b.strength - a.strength || a.id.localeCompare(b.id));
    if (alive.length === 1) break;
    playing = alive;
    waiting = [];
  }
  return { rounds, winner: alive[0].id, byes: byes.map((c) => c.id) };
}

/** Smallest field that gets a league phase; fewer clubs go straight to the knockout. */
export const MIN_LEAGUE_PHASE = 8;

/**
 * The continental competition: a league phase of groups of four (home and away) when at least
 * {@link MIN_LEAGUE_PHASE} clubs qualified, then a two-legged knockout among the top two of each group
 * (or among all clubs when the field is small).
 */
export function continentalPhase(qualified: PyramidClub[], seed: number): { groups: { name: string; table: TableRow[] }[]; cup: Cup } {
  if (qualified.length < MIN_LEAGUE_PHASE) return { groups: [], cup: knockout(qualified, seed, true) };
  const ranked = [...qualified].sort((a, b) => b.strength - a.strength || a.id.localeCompare(b.id));
  const byId = new Map(ranked.map((c) => [c.id, c]));
  const groups = drawGroups(ranked).map((clubs, i) => {
    const name = 'Group ' + String.fromCharCode(65 + i);
    return { name, table: playDivision({ name, tier: 1, clubs }, hash(seed, 'group', i)) };
  });
  const through = groups.flatMap((g) => g.table.slice(0, 2)).map((r) => byId.get(r.id)!);
  return { groups, cup: knockout(through, hash(seed, 'ko'), true) };
}

/** A country's year: its league season, its cup, and the continental places it earned. */
export interface WorldSeason {
  countries: { season: CountrySeason; cup: Cup }[];
  /** The knockout phase of the continental cup. */
  continental: Cup;
  /** The league phase before it: groups of four, home and away. Empty when too few clubs qualified. */
  leaguePhase: { name: string; table: TableRow[] }[];
  /** Name of every club by id, for display. */
  names: Record<string, string>;
}

/**
 * Play one year across all countries: each plays its league and a domestic cup open to every
 * club in the pyramid, then the clubs that qualified play the two-legged continental cup.
 * Returns the new pyramids with the summary. Needs at least two clubs qualified in total.
 */
export function worldSeason(pyramids: Pyramid[], seed: number): { pyramids: Pyramid[]; result: WorldSeason } {
  const names: Record<string, string> = {};
  const next: Pyramid[] = [];
  const countries: WorldSeason['countries'] = [];
  const qualified: PyramidClub[] = [];
  for (const p of pyramids) {
    const clubs = p.divisions.flatMap((d) => d.clubs);
    for (const c of clubs) names[c.id] = c.name;
    const { season, pyramid } = playSeason(p, hash(seed, p.country));
    const cup = knockout(clubs, hash(seed, p.country, 'cup'));
    // A cup winner from outside the top places takes one extra continental place, as in many leagues.
    const places = season.continental.map((n) => clubs.find((c) => c.name === n)!);
    const cupWinner = clubs.find((c) => c.id === cup.winner)!;
    if (!places.includes(cupWinner)) places.push(cupWinner);
    qualified.push(...places);
    countries.push({ season, cup });
    next.push(pyramid);
  }
  const phase = continentalPhase(qualified, hash(seed, 'continental'));
  return { pyramids: next, result: { countries, continental: phase.cup, leaguePhase: phase.groups, names } };
}
