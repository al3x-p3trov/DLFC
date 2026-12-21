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
 * A league's double round-robin calendar. Entries are indices into the season's club list;
 * club 0 is the managed club. The original four-club order remains stable for its saved seasons.
 */
/** The original four-club fixture order, retained for existing seasons. */
export const schedule = [
  [0, 1],
  [2, 3],
  [2, 0],
  [3, 1],
  [0, 3],
  [1, 2],
  [1, 0],
  [3, 2],
  [0, 2],
  [1, 3],
  [3, 0],
  [2, 1],
] as const;

/** Bounds for a league's club count, covering the real and generated divisions. */
export const MIN_LEAGUE_CLUBS = 2;
export const MAX_LEAGUE_CLUBS = 32;

/** A home and away club's indices in the season. */
export type ScheduledFixture = readonly [home: number, away: number];
const calendars = new Map<number, readonly ScheduledFixture[]>([[4, schedule]]);

/** One round contains half the clubs, rounded down when one club has a bye. */
export const fixturesPerMatchday = (clubs: number): number => Math.floor(clubs / 2);

/** Matchdays per double round robin; odd leagues need a bye for every club in each half. */
export const matchdayCount = (clubs: number): number => 2 * (clubs - 1 + (clubs % 2));

/** Matches played by each club in a whole season. */
export const matchesPerClub = (clubs: number): number => 2 * (clubs - 1);

/** Matchday of a zero-based fixture index, starting at 1. */
export function matchdayAt(index: number, clubs = 4): number {
  return Math.floor(index / fixturesPerMatchday(clubs)) + 1;
}

/**
 * The circle method keeps club 0 fixed and rotates the others. Each pair meets once before every
 * fixture is reversed for the second half. A dummy club makes an odd league's byes explicit.
 */
export function leagueSchedule(count: number): readonly ScheduledFixture[] {
  if (!Number.isInteger(count) || count < MIN_LEAGUE_CLUBS || count > MAX_LEAGUE_CLUBS) throw Error('Invalid league size');
  const existing = calendars.get(count);
  if (existing) return existing;
  const ring = Array.from({ length: count }, (_, i) => i);
  if (count % 2) ring.push(-1);
  const first: ScheduledFixture[] = [];
  for (let round = 0; round < ring.length - 1; round++) {
    for (let i = 0; i < ring.length / 2; i++) {
      const a = ring[i];
      const b = ring[ring.length - 1 - i];
      if (a === -1 || b === -1) continue;
      first.push((round + i) % 2 === 0 ? [a, b] : [b, a]);
    }
    ring.splice(1, 0, ring.pop()!);
  }
  const both = [...first, ...first.map(([h, a]): ScheduledFixture => [a, h])];
  calendars.set(count, both);
  return both;
}

/** Completed whole matchdays since a deal made after `then` fixtures. */
export function elapsedMatchdays(s: { sides: readonly unknown[]; log: readonly unknown[] }, then: number): number {
  const size = fixturesPerMatchday(s.sides.length);
  return Math.floor(s.log.length / size) - Math.floor(then / size);
}

/** All fixtures of the current season, cached by league size. */
export const scheduleOf = (s: { sides: readonly unknown[] }): readonly ScheduledFixture[] => leagueSchedule(s.sides.length);
