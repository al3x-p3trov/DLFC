/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/** Career performance budgets and a long save, using the fast model for the managed fixture too. */
import { expect, it } from 'vitest';
import { selectSide, type Member } from '../src/sim/clubs';
import { attachCareerPyramid, careerClubs } from '../src/game/careerPyramid';
import { encodeSeason } from '../src/game/leagueCodec';
import { createSeason, next, recordMatchday, rollover, type Result, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { scheduleOf } from '../src/game/fixtures';
import { quickResult } from '../src/game/quickMatch';
import { MAX_SQUAD_SIZE, squadOf } from '../src/game/market';
import { changeClub, jobOffers } from '../src/game/jobs';
import { assign } from '../src/game/scouting';

const roles = ['GK', 'DC', 'DC', 'DL', 'DR', 'MC', 'MC', 'ML', 'MR', 'STC', 'STC'];
const positions = ['GK', 'SW', 'DL', 'DC', 'DR', 'DM', 'ML', 'MC', 'MR', 'AML', 'AMC', 'AMR', 'STC', 'WBL', 'WBR'];

function clubs(count: number, tier: number) {
  return Array.from({ length: count }, (_, c) => {
    const name = 'Club ' + tier + '-' + c;
    const pool = Array.from({ length: 40 }, (_, p): Member => [
      `${tier}:${c}:${p}`,
      'Player ' + p,
      'Land',
      'Division ' + tier,
      name,
      roles[p % roles.length],
      Array(47).fill(Math.max(5, 15 - tier + ((p + c) % 4))),
      positions.map((position) => (position === roles[p % roles.length] ? 20 : 1)),
      ['1', '0', '', '', 'false', '', '', ''],
    ]);
    return selectSide(pool, '11v11');
  });
}

function fastPrimary(s: Season): Result {
  const f = next(s);
  const [h, a] = f.reverse ? [f.teams[1], f.teams[0]] : f.teams;
  const result = quickResult(h, a, f.seed);
  return { index: f.index, seed: f.seed, mode: 'holiday', score: result.score, goals: result.goals, reports: result.reports.flat() };
}

it('resolves a twenty-club background matchday within fifty milliseconds and a fast season within three seconds', () => {
  let s = createSeason(clubs(20, 1), '11v11', 9);
  const timings: number[] = [];
  const started = performance.now();
  while (s.log.length < scheduleOf(s).length) {
    const primary = fastPrimary(s);
    const start = performance.now();
    s = recordMatchday(s, primary);
    timings.push(performance.now() - start);
  }
  const whole = performance.now() - started;
  const ordered = [...timings].sort((a, b) => a - b);
  const p95 = ordered[Math.floor(ordered.length * 0.95)];
  console.log(`Career background matchday p95 ${p95.toFixed(1)} ms, max ${Math.max(...timings).toFixed(1)} ms; season ${whole.toFixed(0)} ms`);
  expect(Math.max(...timings)).toBeLessThan(50);
  expect(whole).toBeLessThan(3000);
}, 20000);

it('soaks one hundred seasons with all five divisions, promotion, free agents and valid bounded saves', () => {
  const divisions = Array.from({ length: 5 }, (_, i) => ({ name: 'Division ' + (i + 1), tier: i + 1, clubs: clubs(16, i + 1) }));
  let s = attachCareerPyramid(createSeason(divisions[2].clubs, '11v11', 9), 'Land', 3, divisions);
  const initialIds = new Set(careerClubs(s).map((side) => side.id));
  let sizeAt20 = 0;
  let promotionOrRelegation = false;
  const started = performance.now();
  for (let year = 1; year <= 100; year++) {
    if (s.unemployed) {
      const offer = jobOffers(s)[0];
      if (offer) s = changeClub(s, offer.id);
    }
    const target = s.sides[1].bench[0];
    if (target) {
      const watch = assign(s, target.uid);
      if (watch.ok) s = watch.season;
    }
    while (s.log.length < scheduleOf(s).length) s = recordMatchday(s, fastPrimary(s));
    const previousTier = s.pyramid?.activeTier;
    s = rollover(s);
    expect(s.year).toBe(year + 1);
    expect(s.sides).toHaveLength(16);
    const world = careerClubs(s);
    expect(world).toHaveLength(80);
    expect(new Set(world.map((side) => side.id))).toEqual(initialIds);
    expect(world.every((side) => squadOf(side).length <= MAX_SQUAD_SIZE)).toBe(true);
    promotionOrRelegation ||= previousTier !== s.pyramid?.activeTier;
    if (year % 10 === 0) {
      const save = JSON.stringify(encodeSeason(s));
      s = validateSave(JSON.parse(save));
      if (year === 20) sizeAt20 = save.length;
    }
  }
  const size = JSON.stringify(encodeSeason(s)).length;
  console.log(`100 career seasons in ${Math.round(performance.now() - started)} ms; save ${size} bytes`);
  expect(promotionOrRelegation).toBe(true);
  expect(size).toBeLessThan(sizeAt20 * 1.5);
}, 120000);
