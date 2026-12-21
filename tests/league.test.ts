/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { it, expect } from 'vitest';
import { schedule, standings, createSeason, conditionAt, record, recordMatchday, rollover, next, simulate } from '../src/game/league';
import { calendarOf, currentWeek, transferWindow, windowForMonth } from '../src/game/calendar';
import { leagueSchedule, matchdayAt, matchdayCount, fixturesPerMatchday, matchesPerClub, scheduleOf } from '../src/game/fixtures';
import { quickResult } from '../src/game/quickMatch';
import { attachCareerPyramid, careerClubs, careerDivision } from '../src/game/careerPyramid';
import { inbox } from '../src/game/inbox';
import { staffOf } from '../src/game/market';
import { encodeSeason } from '../src/game/leagueCodec';
import { selectSide, type Member } from '../src/sim/clubs';
const sides = ['East', 'North', 'West', 'South'].map((name, k) =>
  selectSide(
    Array.from({ length: 11 }, (_, i): Member => [
      String(11 * k + i),
      'Player ' + i,
      'Land',
      'Division',
      name,
      i ? 'STC' : 'GK',
      Array(47).fill(12),
      [i ? 1 : 20, ...Array(14).fill(12)],
      ['123', '0', '', '', 'false', '', '', ''],
    ]),
    '11v11',
  ),
);
it('creates six balanced rounds and commits each fixture once', () => {
  let s = createSeason(sides, '11v11', 17);
  expect(new Set(schedule.map((pair) => pair.join())).size).toBe(12);
  for (let r = 0; r < 6; r++) expect(new Set(schedule.slice(r * 2, r * 2 + 2).flat()).size).toBe(4);
  for (let i = 0; i < 12; i++) {
    const { index, seed } = next(s);
    const result = { index, seed, mode: 'play' as const, score: [1, 0] as [number, number], goals: [] };
    s = record(s, result);
    expect(() => record(s, result)).toThrow();
  }
  expect(standings(s).every((row) => row.pts === 9 && row.gf === 3 && row.ga === 3 && row.p === 6)).toBe(true);
  expect(rollover(s).log).toHaveLength(0);
});
it('schedules complete home and away leagues with one fixture per club each matchday', () => {
  for (const n of [2, 4, 14, 15, 16, 17, 18, 20, 22, 24]) {
    const fixtures = leagueSchedule(n);
    const perDay = fixturesPerMatchday(n);
    expect(fixtures).toHaveLength(n * (n - 1));
    expect(new Set(fixtures.map((p) => p.join())).size).toBe(fixtures.length);
    expect(matchdayAt(fixtures.length - 1, n)).toBe(matchdayCount(n));
    for (let day = 0; day < matchdayCount(n); day++) {
      const pairs = fixtures.slice(day * perDay, (day + 1) * perDay);
      expect(new Set(pairs.flat()).size).toBe(n - (n % 2));
    }
    for (let side = 0; side < n; side++) {
      expect(fixtures.filter(([h]) => h === side)).toHaveLength(n - 1);
      expect(fixtures.filter(([, a]) => a === side)).toHaveLength(n - 1);
    }
  }
});

const fullLeague = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const base = sides[i % sides.length];
    const unique = (p: (typeof base.starters)[number]) => ({ ...p, uid: i + ':' + p.uid });
    return { ...base, id: 'club-' + i, name: 'Club ' + i, starters: base.starters.map(unique), bench: base.bench.map(unique) };
  });

it('records, restores and rolls over a twenty-club season with 38 matches for each club', () => {
  let s = createSeason(fullLeague(20), '11v11', 9);
  const schedule = scheduleOf(s);
  const calendar = calendarOf(s);
  expect(calendar).toHaveLength(38);
  expect(calendar[0].number).toBe(1);
  expect(transferWindow(s)).toBe('summer');
  expect(calendar.every((week) => new Date(week.saturday).getUTCDay() === 6)).toBe(true);
  expect(calendar.every((week) => week.trainingDays.map((d) => new Date(d).getUTCDay()).join() === '1,2,3,4,5')).toBe(true);
  expect(calendar.some((week) => week.window === 'winter' && new Date(week.saturday).getUTCMonth() === 0)).toBe(true);
  expect(calendar.every((week) => week.fixtures.length === 10)).toBe(true);
  expect(windowForMonth(3)).toBeUndefined();
  for (const [index, [h, a]] of schedule.entries()) {
    s = record(s, { index, seed: s.seed + index, mode: 'sim', score: h === 0 ? [0, 1] : a === 0 ? [1, 0] : [1, 1], goals: [] });
    if (index === 9) expect(currentWeek(s).number).toBe(2);
  }
  expect(s.log).toHaveLength(380);
  expect(transferWindow(s)).toBeUndefined();
  expect(standings(s).every((row) => row.p === matchesPerClub(20))).toBe(true);
  expect(standings(s).at(-1)?.i).toBe(0);
  expect(validateSave(JSON.parse(JSON.stringify(s)))).toEqual(s);
  const year2 = rollover(s);
  expect(year2.sides).toHaveLength(20);
  expect(year2.lastFinish).toBe(19);
  expect(year2.log).toHaveLength(0);
  expect(year2.seed).toBe(389);
  expect(() => validateSave(JSON.parse(JSON.stringify(year2)))).not.toThrow();
});

it('commits a complete matchday with one engine result, deterministic rival results and player reports', () => {
  const s = createSeason(fullLeague(20), '11v11', 21);
  const primary = simulate(s, 'sim');
  const played = recordMatchday(s, primary);
  expect(played.log).toHaveLength(10);
  expect(played.log[0]).toEqual(primary);
  expect(recordMatchday(s, primary)).toEqual(played);
  expect(() => recordMatchday(played, primary)).toThrow();
  expect(next(played).index).toBe(10);
  expect(currentWeek(played).number).toBe(2);
  expect(standings(played).every((r) => r.p === 1)).toBe(true);
  for (const result of played.log.slice(1)) {
    const [h, a] = scheduleOf(s)[result.index];
    expect(result.goals).toHaveLength(result.score[0] + result.score[1]);
    expect(result.reports).toHaveLength(22);
    expect(result.money).toHaveLength(2);
    for (const goal of result.goals) {
      const side = s.sides[goal.team === 0 ? h : a];
      expect(side.starters.some((p) => p.name === goal.name)).toBe(true);
    }
  }
  expect(
    played.log
      .slice(1)
      .flatMap((r) => r.reports ?? [])
      .some((p) => p.yellow > 0 || p.red),
  ).toBe(true);
  const condition = Object.values(conditionAt(played));
  expect(condition).toHaveLength(220);
  expect(condition.some((p) => p.injured > 0)).toBe(true);
  expect(validateSave(JSON.parse(JSON.stringify(played)))).toEqual(played);
}, 20000);

it('simulates every rival on a bye matchday without playing a 3D fixture', () => {
  const s = createSeason(fullLeague(15), '11v11', 8);
  expect(next(s).managed).toBe(false);
  const a = simulate(s, 'sim');
  const b = simulate(s, 'sim');
  expect(a).toEqual(b);
  expect(a.reports).toHaveLength(22);
  const played = recordMatchday(s, a);
  expect(played.log).toHaveLength(7);
  expect(standings(played).find((row) => row.i === 0)?.p).toBe(0);
  expect(standings(played).filter((row) => row.p === 1)).toHaveLength(14);
  expect(currentWeek(played).number).toBe(2);
});

it('quick matches keep the goal and player-card records consistent across seeds', () => {
  const [home, away] = fullLeague(2);
  let goals = 0;
  let cards = 0;
  for (let seed = 0; seed < 100; seed++) {
    const result = quickResult(home, away, seed);
    expect(result.goals).toHaveLength(result.score[0] + result.score[1]);
    const reports = result.reports.flat();
    expect(reports).toHaveLength(22);
    expect(reports.every((p) => p.minutes >= 0 && p.minutes <= 90 && p.yellow >= 0 && p.yellow <= 2)).toBe(true);
    goals += result.goals.length;
    cards += reports.filter((p) => p.yellow || p.red).length;
  }
  expect(goals).toBeGreaterThan(0);
  expect(cards).toBeGreaterThan(0);
});

it('stores a twenty-four-club, forty-player season in a compact version-two save', () => {
  const squads = fullLeague(24).map((side) => ({
    ...side,
    bench: Array.from({ length: 29 }, (_, i) => ({ ...side.starters[i % 11], uid: side.id + ':reserve-' + i })),
  }));
  let s = createSeason(squads, '11v11', 9);
  while (s.log.length < scheduleOf(s).length) {
    const f = next(s);
    const [home, away] = f.reverse ? [f.teams[1], f.teams[0]] : f.teams;
    const match = quickResult(home, away, f.seed);
    s = recordMatchday(s, {
      index: f.index,
      seed: f.seed,
      mode: 'sim',
      score: match.score,
      goals: match.goals,
      reports: match.reports.flat().map((r) => ({ ...r, care: { physio: 1, coach: 1, load: 0 } })),
      money: [123, 456],
    });
  }
  expect(s.log).toHaveLength(552);
  expect(standings(s).every((r) => r.p === 46)).toBe(true);
  const compact = encodeSeason(s);
  const text = JSON.stringify(compact);
  expect(compact.version).toBe(2);
  expect(compact.reportUids).toHaveLength(960);
  expect(text.length).toBeLessThan(1_500_000);
  expect(text.length).toBeLessThan(JSON.stringify(s).length * 0.5);
  expect(validateSave(JSON.parse(text))).toEqual(s);
  const bad = JSON.parse(text);
  bad.log[0][4][0][0] = 100000;
  expect(() => validateSave(bad)).toThrow('Invalid compact player report');
  const old = { ...s, version: 1 } as unknown as typeof s;
  expect(() => validateSave(old)).toThrow('incompatible with version 2');
}, 20000);

it('promotes the managed club into the top flight while retaining its squad and finances', () => {
  const lower = fullLeague(8);
  const upper = fullLeague(8).map((side) => ({
    ...side,
    name: 'Upper ' + side.name,
    id: 'upper-' + side.id,
    starters: side.starters.map((p) => ({ ...p, uid: 'upper-' + p.uid })),
  }));
  let s = attachCareerPyramid(createSeason(lower, '11v11', 9), 'Land', 2, [
    { name: 'Top flight', tier: 1, clubs: upper },
    { name: 'Second tier', tier: 2, clubs: [] },
  ]);
  const managed = s.sides[0].id;
  const before = new Set(careerClubs(s).map((side) => side.id));
  s.market!.staff[managed].coach = 3;
  for (const [index, [h, a]] of scheduleOf(s).entries()) {
    s = record(s, { index, seed: s.seed + index, mode: 'sim', score: h === 0 ? [3, 0] : a === 0 ? [0, 3] : [1, 1], goals: [] });
  }
  expect(standings(s)[0].i).toBe(0);
  const moved = rollover(s);
  expect(moved.sides[0].id).toBe(managed);
  expect(careerDivision(moved)).toBe('Top flight');
  expect(moved.pyramid?.activeTier).toBe(1);
  expect(moved.sides[0].leagueTier).toBe(1);
  expect(moved.sides[0].starters.every((p) => p.leagueTier === 1)).toBe(true);
  expect(moved.sides).toHaveLength(8);
  expect(careerClubs(moved)).toHaveLength(16);
  expect(new Set(careerClubs(moved).map((side) => side.id))).toEqual(before);
  expect(staffOf(moved, managed).coach).toBe(3);
  expect(inbox(moved).some((m) => m.text.startsWith('Promoted to Top flight'))).toBe(true);
  expect(validateSave(JSON.parse(JSON.stringify(encodeSeason(moved))))).toEqual(moved);
});

it('relegates the managed bottom club and keeps the previous finish valid in a smaller division', () => {
  const upper = fullLeague(12);
  const lower = fullLeague(8).map((side) => ({
    ...side,
    name: 'Lower ' + side.name,
    id: 'lower-' + side.id,
    starters: side.starters.map((p) => ({ ...p, uid: 'lower-' + p.uid })),
  }));
  let s = attachCareerPyramid(createSeason(upper, '11v11', 12), 'Land', 1, [
    { name: 'Top flight', tier: 1, clubs: [] },
    { name: 'Second tier', tier: 2, clubs: lower },
  ]);
  const managed = s.sides[0].id;
  const before = new Set(careerClubs(s).map((side) => side.id));
  for (const [index, [h, a]] of scheduleOf(s).entries()) {
    s = record(s, { index, seed: s.seed + index, mode: 'sim', score: h === 0 ? [0, 3] : a === 0 ? [3, 0] : [1, 1], goals: [] });
  }
  const moved = rollover(s);
  expect(moved.sides[0].id).toBe(managed);
  expect(moved.pyramid?.activeTier).toBe(2);
  expect(moved.sides[0].leagueTier).toBe(2);
  expect(moved.sides[0].starters.every((p) => p.leagueTier === 2)).toBe(true);
  expect(moved.sides).toHaveLength(8);
  expect(moved.lastFinish).toBe(11);
  expect(moved.lastLeagueSize).toBe(12);
  expect(new Set(careerClubs(moved).map((side) => side.id))).toEqual(before);
  expect(inbox(moved).some((m) => m.text.startsWith('Relegated to Second tier'))).toBe(true);
  expect(validateSave(JSON.parse(JSON.stringify(encodeSeason(moved))))).toEqual(moved);
});

it('uses the same seeded match for holiday and sim', () => {
  const s = createSeason(sides, '11v11', 78);
  const a = simulate(s, 'sim'),
    b = simulate(s, 'holiday');
  expect(a.score).toEqual(b.score);
  expect(a.goals).toEqual(b.goals);
}, 20000);

import { validateSave } from '../src/game/leagueSave';
it('restores a saved result and rejects duplicate events and invalid player ratings', () => {
  const s = createSeason(sides, '11v11', 72);
  const game = record(s, { index: 0, seed: 72, score: [0, 0], goals: [], mode: 'play' });
  expect(validateSave(JSON.parse(JSON.stringify(game)))).toEqual(game);
  expect(() => validateSave({ ...game, log: [...game.log, ...game.log] })).toThrow();
  const bad = structuredClone(game);
  bad.sides[1].starters[0].speed = 8;
  expect(() => validateSave(bad)).toThrow();
});
