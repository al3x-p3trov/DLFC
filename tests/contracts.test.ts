/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { describe, it, expect } from 'vitest';
import { ageContracts, MAX_YEARS, renew, renewalCost, RENEWAL_YEARS, yearsLeft } from '../src/game/contracts';
import { inbox } from '../src/game/inbox';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { balance, MIN_SQUAD, squadOf } from '../src/game/market';
import { selectSide, type Member } from '../src/sim/clubs';

const club = (name: string, k: number) =>
  selectSide(
    Array.from({ length: 20 }, (_, i): Member => [
      String(100 * k + i),
      name + ' ' + i,
      'L',
      'D',
      name,
      i === 0 || i === 11 ? 'GK' : ['DC', 'MC', 'STC'][i % 3],
      Array(47).fill(8 + ((i * 5 + k) % 9)),
      (() => {
        const r = Array(15).fill(0);
        r[i === 0 || i === 11 ? 0 : [3, 7, 12][i % 3]] = 20;
        return r;
      })(),
      ['1', '0', '', '', 'f', '', '', ''],
    ]),
    '11v11',
  );
const fresh = (): Season => createSeason(['A', 'B', 'C', 'D'].map(club), '11v11', 5);
const play = (s: Season): Season => {
  let t = s;
  for (let i = 0; i < 12; i++) {
    const f = next(t);
    t = record(t, { index: i, seed: f.seed, mode: 'sim', score: [1, 0], goals: [] });
  }
  return t;
};

describe('contracts', () => {
  it('spread unset contracts over one to four seasons, repeatably', () => {
    const years = squadOf(fresh().sides[0]).map(yearsLeft);
    expect(Math.min(...years)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...years)).toBeLessThanOrEqual(4);
    expect(new Set(years).size).toBeGreaterThan(1);
    expect(squadOf(fresh().sides[0]).map(yearsLeft)).toEqual(years);
  });
  it('renew for a fee, extend the deal, and refuse the unaffordable, the long and the unemployed', () => {
    const s = fresh();
    const p = squadOf(s.sides[0]).find((q) => yearsLeft(q) < MAX_YEARS)!;
    const r = renew(s, p.uid);
    if (!r.ok) throw Error(r.reason);
    const after = squadOf(r.season.sides[0]).find((q) => q.uid === p.uid)!;
    expect(yearsLeft(after)).toBe(Math.min(MAX_YEARS, yearsLeft(p) + RENEWAL_YEARS));
    expect(balance(r.season, s.sides[0].id)).toBe(balance(s, s.sides[0].id) - renewalCost(p));
    expect(inbox(r.season).some((m) => m.text.startsWith('Renewed ' + p.name))).toBe(true);
    expect(validateSave(JSON.parse(JSON.stringify(r.season))).year).toBe(1);
    const broke = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 0 } } };
    expect(renew(broke, p.uid).ok).toBe(false);
    expect(renew({ ...s, unemployed: true }, p.uid).ok).toBe(false);
    const maxed = {
      ...s,
      sides: s.sides.map((x, i) =>
        i === 0
          ? {
              ...x,
              bench: x.bench.map((q) => (q.uid === p.uid ? { ...q, years: MAX_YEARS } : q)),
              starters: x.starters.map((q) => (q.uid === p.uid ? { ...q, years: MAX_YEARS } : q)),
            }
          : x,
      ),
    };
    expect(renew(maxed, p.uid).ok).toBe(false);
    expect(renew(s, 'nobody').ok).toBe(false);
  });
  it('run down each summer: the managed club loses expired players but stays legal, computer clubs renew', () => {
    const s = fresh();
    const expire = (x: (typeof s.sides)[number]) => ({
      ...x,
      starters: x.starters.map((p) => ({ ...p, years: 1 })),
      bench: x.bench.map((p) => ({ ...p, years: 1 })),
    });
    const managed = ageContracts(expire(s.sides[0]), true);
    expect(managed.left.length).toBeGreaterThan(0);
    expect(squadOf(managed.side).length).toBeGreaterThanOrEqual(MIN_SQUAD);
    expect(managed.side.starters.map((p) => p.role)).toEqual(s.sides[0].starters.map((p) => p.role));
    for (const p of squadOf(managed.side)) expect(yearsLeft(p)).toBeGreaterThanOrEqual(1);
    const ai = ageContracts(expire(s.sides[1]), false);
    expect(ai.left).toEqual([]);
    expect(squadOf(ai.side)).toHaveLength(squadOf(s.sides[1]).length);
    expect(squadOf(ai.side).every((p) => p.years === 3)).toBe(true);
  });
  it('lose a year at rollover and stay legal over many seasons', () => {
    let s = fresh();
    for (let y = 1; y <= 15; y++) {
      s = rollover(play(s));
      expect(validateSave(JSON.parse(JSON.stringify(s))).year).toBe(y + 1);
      for (const side of s.sides) {
        expect(squadOf(side).length).toBeGreaterThanOrEqual(MIN_SQUAD);
        expect(side.starters).toHaveLength(11);
        for (const p of squadOf(side)) expect(yearsLeft(p)).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
