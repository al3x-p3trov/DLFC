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
 * The board: goals, confidence, press questions, reputation, warnings and the sack.
 */

import { describe, expect, it } from 'vitest';
import {
  answerPress,
  boardOf,
  confidenceNow,
  freshBoard,
  goalStatus,
  goalsOf,
  patience,
  pressPoints,
  pressQuestion,
  strengthRank,
  verdictOf,
} from '../src/game/board';
import { schedule } from '../src/game/fixtures';
import { jobOffers, changeClub } from '../src/game/jobs';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { selectSide, type Member } from '../src/sim/clubs';

const club = (name: string, k: number, strong: number) =>
  Array.from({ length: 16 }, (_, i): Member => [
    String(100 * k + i),
    'Player ' + k + '-' + i,
    'Land',
    'Division',
    name,
    i % 8 === 0 ? 'GK' : 'STC',
    Array(47).fill(strong),
    [i % 8 === 0 ? 20 : 1, ...Array(14).fill(12)],
    ['123', '0', '', '', 'false', '', '', ''],
  ]);
/** Four clubs; the first is the managed one with attribute level `mine`, the others 14, 12, 10. */
const fresh = (mine = 16): Season =>
  createSeason([selectSide(club('Mine', 0, mine), '11v11'), ...[14, 12, 10].map((v, k) => selectSide(club('Rival' + k, k + 1, v), '11v11'))], '11v11', 3);
/** Play the next fixture; the managed club wins, draws or loses it, other fixtures are drawn 0-0. */
function step(s: Season, outcome: 'W' | 'D' | 'L'): Season {
  const f = next(s);
  const at = (schedule[f.index] as readonly number[]).indexOf(0);
  const score: [number, number] = at < 0 || outcome === 'D' ? [0, 0] : at === 0 ? (outcome === 'W' ? [2, 0] : [0, 2]) : outcome === 'W' ? [0, 2] : [2, 0];
  return record(s, { index: f.index, seed: f.seed, mode: 'sim', score, goals: [] });
}
const season = (s: Season, outcome: 'W' | 'D' | 'L'): Season => {
  for (let i = 0; i < 12; i++) s = step(s, outcome);
  return s;
};

describe('goals', () => {
  it('rank the club by strength: the strongest must win the league, the weakest needs only to avoid last', () => {
    expect(strengthRank(fresh(16))).toBe(1);
    expect(goalsOf(fresh(16))).toEqual({ place: 1, wins: 4 });
    expect(strengthRank(fresh(9))).toBe(4);
    expect(goalsOf(fresh(9))).toEqual({ place: 3, wins: 1 });
  });

  it('track the place and wins as the season goes', () => {
    let s = fresh();
    expect(goalStatus(s).played).toBe(0);
    s = season(s, 'W');
    const st = goalStatus(s);
    expect(st).toMatchObject({ place: 1, placeMet: true, winsMet: true, played: 6, wins: 6 });
  });
});

describe('confidence and press', () => {
  it("starts at the manager's patience and moves with results", () => {
    const s = fresh();
    expect(confidenceNow(s)).toBe(patience(50));
    expect(confidenceNow(step(s, 'W'))).toBeGreaterThan(confidenceNow(s));
    expect(confidenceNow(step(s, 'L'))).toBeLessThan(confidenceNow(s));
  });

  it('asks one question before each fixture and takes one answer', () => {
    let s = fresh();
    const q = pressQuestion(s)!;
    expect(q.index).toBe(0);
    expect(q.answers).toHaveLength(3);
    s = answerPress(s, 2);
    expect(pressQuestion(s)).toBeUndefined();
    expect(() => answerPress(s, 1)).toThrow();
    s = step(s, 'W');
    expect(pressQuestion(s)!.index).toBe(1);
  });

  it('pays careful answers a little, bold ones a lot or nothing at all', () => {
    expect([0, 1, 2].map((a) => pressPoints(a, 'W'))).toEqual([1, 2, 4]);
    expect([0, 1, 2].map((a) => pressPoints(a, 'L'))).toEqual([1, -2, -4]);
    const bold = step(answerPress(fresh(), 2), 'L');
    const careful = step(answerPress(fresh(), 0), 'L');
    expect(confidenceNow(careful)).toBeGreaterThan(confidenceNow(bold));
  });

  it('asks nothing when the season is over or the manager is unemployed', () => {
    expect(pressQuestion(season(fresh(), 'W'))).toBeUndefined();
    expect(pressQuestion({ ...fresh(), unemployed: true })).toBeUndefined();
  });
});

describe('verdicts, reputation and the sack', () => {
  it('has no verdict until the season ends, then rewards a winning season', () => {
    expect(verdictOf(fresh())).toBeUndefined();
    expect(['delighted', 'satisfied']).toContain(verdictOf(season(fresh(), 'W'))!.verdict);
  });

  it('warns after a first disastrous season and sacks after a second', () => {
    const s1 = season(fresh(10), 'L');
    expect(verdictOf(s1)!.verdict).toBe('warning');
    const r1 = rollover(s1);
    expect(r1.unemployed).not.toBe(true);
    expect(boardOf(r1).warnings).toBe(1);
    expect(boardOf(r1).reputation).toBeLessThan(50);
    const s2 = season(r1, 'L');
    expect(verdictOf(s2)!.verdict).toBe('sacked');
    const r2 = rollover(s2);
    expect(r2.unemployed).toBe(true);
    expect(boardOf(r2).warnings).toBe(0);
  });

  it('raises reputation and the next start confidence after a title', () => {
    const r = rollover(season(fresh(), 'W'));
    expect(boardOf(r).reputation).toBeGreaterThan(50);
    expect(boardOf(r).confidence).toBeGreaterThan(patience(50) - 1);
    expect(boardOf(r).press).toEqual({});
  });

  it('gives a new club a fresh board but keeps the reputation', () => {
    const s = rollover(season(fresh(10), 'L'));
    const b = freshBoard(s);
    expect(b.warnings).toBe(0);
    expect(b.reputation).toBe(boardOf(s).reputation);
    const offers = jobOffers(s);
    if (offers.length) expect(boardOf(changeClub(s, offers[0].id)).warnings).toBe(0);
  });

  it('survives a round trip through a save and rejects a corrupted board', () => {
    const s = answerPress(step(fresh(), 'W'), 1);
    expect(validateSave(JSON.parse(JSON.stringify(s))).board?.press).toEqual({ '1': 1 });
    for (const board of [
      { confidence: 101, reputation: 5, warnings: 0, press: {} },
      { confidence: 5, reputation: 5, warnings: 0, press: { x: 1 } },
      { confidence: 5, reputation: 5, warnings: 0, press: { '1': 7 } },
    ])
      expect(() => validateSave(JSON.parse(JSON.stringify({ ...s, board })))).toThrow();
  });
});
