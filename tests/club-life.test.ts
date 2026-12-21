/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/** The money ledger, income and expenditure groups, and the stadium stands. */

/** Instructions, the team talk, the dressing room, honours and challenges. */

import { describe, expect, it } from 'vitest';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { challengesOf, fanMood, groupsOf, happinessOf, leadersOf, setInstruction, setTalk } from '../src/game/clubLife';
import { applyOrders } from '../src/game/orders';
import { squadOf } from '../src/game/market';
import { selectSide, type Member } from '../src/sim/clubs';

const club = (name: string, k: number) =>
  Array.from({ length: 16 }, (_, i): Member => [
    String(100 * k + i),
    'Player ' + k + '-' + i,
    'Land',
    'Division',
    name,
    i % 8 === 0 ? 'GK' : 'STC',
    Array(47).fill(10 + (i % 5)),
    [i % 8 === 0 ? 20 : 1, ...Array(14).fill(12)],
    ['123', '0', '', '', 'false', '', '', ''],
  ]);
const fresh = (): Season =>
  createSeason(
    ['East', 'North', 'West', 'South'].map((n, k) => selectSide(club(n, k), '11v11')),
    '11v11',
    21,
  );
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const play = (s: Season, n: number, score: [number, number] = [1, 0]): Season => {
  for (let i = 0; i < n; i++) {
    const f = next(s);
    s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score, goals: [] });
  }
  return s;
};

describe('orders', () => {
  it('nudge speed and stamina within bounds, and a talk lasts one match', () => {
    const s = fresh();
    const who = s.sides[0].starters[5];
    const set = ok(setInstruction(s, who.uid, 'attack')).season;
    const side = applyOrders(set.sides[0], set.instructions, 'demand');
    const mine = side.starters.find((p) => p.uid === who.uid)!;
    expect(mine.drain).toBeGreaterThan(who.drain);
    expect(side.starters.every((p) => p.speed >= 0.8 && p.speed <= 1.2 && p.drain >= 0.8 && p.drain <= 1.2)).toBe(true);
    expect(ok(setInstruction(set, who.uid, 'balanced')).season.instructions).toBeUndefined();
    expect(setInstruction(s, 'nobody', 'attack').ok).toBe(false);
    const talked = ok(setTalk(set, 'praise')).season;
    expect(talked.talk).toBe('praise');
    expect(play(talked, 1).talk).toBeUndefined();
    expect(() => validateSave(JSON.parse(JSON.stringify(talked)))).not.toThrow();
    expect(() => validateSave(JSON.parse(JSON.stringify({ ...s, instructions: { x: 'fly' } })))).toThrow();
    expect(setTalk(s, 'shout' as never).ok).toBe(false);
  });
});

describe('dressing room', () => {
  it('derives mood, groups, leaders and happiness from results and playing time', () => {
    const s = fresh();
    expect(fanMood(s)).toBe(60);
    const drawn = fanMood(play(fresh(), 4, [0, 0]));
    expect(drawn).toBeGreaterThan(60);
    expect(drawn).toBeLessThanOrEqual(100);
    expect(groupsOf(s).reduce((a, g) => a + g.players.length, 0)).toBe(squadOf(s.sides[0]).length);
    expect(leadersOf(s)).toHaveLength(3);
    const h = happinessOf(s, squadOf(s.sides[0])[0]);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThanOrEqual(100);
  });
});

describe('honours and challenges', () => {
  it('records each finished season and keeps the saves valid', () => {
    let s = fresh();
    s = play(s, 100 > 0 ? 6 : 0);
    expect(challengesOf(s).find((c) => c.name === 'Winning streak')).toBeDefined();
    let t = s;
    while (t.log.length < 12) t = play(t, 1);
    const n = rollover(t);
    expect(n.honours).toHaveLength(1);
    expect(n.honours![0].year).toBe(t.year);
    expect(() => validateSave(JSON.parse(JSON.stringify(n)))).not.toThrow();
    expect(() => validateSave(JSON.parse(JSON.stringify({ ...n, honours: [{ year: 1, club: '', finish: 0, clubs: 4, tier: 1 }] })))).toThrow();
  });
});
