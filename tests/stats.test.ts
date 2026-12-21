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
 * Season statistics: player and team lines, leaders, records and comparison.
 */

import { describe, expect, it } from 'vitest';
import { schedule } from '../src/game/fixtures';
import { createSeason, next, record, type Season } from '../src/game/league';
import { squadOf } from '../src/game/market';
import { compare, leaders, lineOf, playerLines, records, teamLines } from '../src/game/stats';
import { selectSide, type Member } from '../src/sim/clubs';

const club = (name: string, k: number) =>
  Array.from({ length: 16 }, (_, i): Member => [
    String(100 * k + i),
    'Player ' + k + '-' + i,
    'Land',
    'Division',
    name,
    i % 8 === 0 ? 'GK' : 'STC',
    Array(47).fill(12),
    [i % 8 === 0 ? 20 : 1, ...Array(14).fill(12)],
    ['123', '0', '', '', 'false', '', '', ''],
  ]);
const fresh = (): Season =>
  createSeason(
    ['East', 'North', 'West', 'South'].map((n, k) => selectSide(club(n, k), '11v11')),
    '11v11',
    2,
  );

/** Play the next fixture with a score; `scorer` names a home-side goalscorer. Every match has a home yellow and an away red. */
function play(s: Season, score: [number, number], scorer?: string): Season {
  const f = next(s);
  const [h, a] = schedule[f.index];
  return record(s, {
    index: f.index,
    seed: f.seed,
    mode: 'sim',
    score,
    goals: scorer ? [{ minute: 9, team: 0, name: scorer, ownGoal: false }] : [],
    reports: [
      { uid: squadOf(s.sides[h])[2].uid, minutes: 90, yellow: 1, red: false },
      { uid: squadOf(s.sides[a])[2].uid, minutes: 30, yellow: 0, red: true },
    ],
  });
}

describe('player lines', () => {
  it('are zero before a ball is kicked', () => {
    const s = fresh();
    expect(playerLines(s).every((l) => l.apps === 0 && l.goals === 0 && l.minutes === 0)).toBe(true);
    expect(playerLines(s)).toHaveLength(s.sides.flatMap(squadOf).length);
  });

  it('count appearances, minutes, goals and cards', () => {
    let s = fresh();
    const who = squadOf(s.sides[0])[2];
    s = play(s, [2, 0], who.name);
    expect(lineOf(s, who.uid)).toMatchObject({ apps: 1, minutes: 90, goals: 1, yellows: 1, reds: 0 });
    expect(lineOf(s, squadOf(s.sides[1])[2].uid)).toMatchObject({ apps: 1, minutes: 30, reds: 1 });
  });

  it('ignore own goals', () => {
    let s = fresh();
    const who = squadOf(s.sides[0])[2];
    s = record(s, { index: 0, seed: s.seed, mode: 'sim', score: [1, 0], goals: [{ minute: 3, team: 0, name: who.name, ownGoal: true }] });
    expect(lineOf(s, who.uid)!.goals).toBe(0);
  });
});

describe('leaders and team lines', () => {
  it('ranks scorers and leaves out players with none', () => {
    let s = fresh();
    const a = squadOf(s.sides[0])[2];
    s = play(s, [1, 0], a.name);
    s = play(s, [0, 0]);
    s = play(s, [3, 0], a.name);
    const l = leaders(s);
    expect(l.goals[0]).toMatchObject({ uid: a.uid });
    expect(l.goals.every((x) => x.goals > 0)).toBe(true);
    expect(l.cards.length).toBeGreaterThan(0);
  });

  it('total wins, draws, defeats, clean sheets, unbeaten run and form', () => {
    let s = fresh();
    s = play(s, [2, 0]); // East 2-0 North
    s = play(s, [1, 1]); // West 1-1 South
    s = play(s, [0, 0]); // West 0-0 East
    s = play(s, [0, 3]); // South 0-3 North
    const rows = teamLines(s);
    expect(rows.reduce((n, r) => n + r.played, 0)).toBe(8);
    expect(rows.reduce((n, r) => n + r.gf, 0)).toBe(rows.reduce((n, r) => n + r.ga, 0));
    expect(rows[0]).toMatchObject({ played: 2, won: 1, drawn: 1, lost: 0, cleanSheets: 2, unbeaten: 2 });
    expect(rows[0].form).toEqual(['W', 'D']);
    expect(rows[3]).toMatchObject({ lost: 1, failedToScore: 1 });
  });
});

describe('records and comparison', () => {
  it('has no records before a match, then names the biggest win', () => {
    expect(records(fresh())).toEqual([]);
    const s = play(play(fresh(), [1, 1]), [4, 0]);
    const r = records(s);
    expect(r.find((x) => x.title === 'Biggest win')!.text).toContain('4–0');
    expect(r.find((x) => x.title === 'Most goals in a match')!.text).toContain('4–0');
  });

  it('compares two players, with fewer cards counting as better', () => {
    const s = play(fresh(), [1, 0]);
    const a = squadOf(s.sides[0])[2].uid;
    const b = squadOf(s.sides[1])[2].uid;
    const rows = compare(s, a, b)!;
    expect(rows.find((x) => x.label === 'Minutes')).toMatchObject({ values: [90, 30], better: 0 });
    expect(rows.find((x) => x.label === 'Red cards')).toMatchObject({ values: [0, 1], better: 0 });
    expect(rows.find((x) => x.label === 'Rating')!.better).toBe(-1);
    expect(compare(s, a, 'nobody')).toBeUndefined();
  });
});
