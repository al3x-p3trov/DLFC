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

/** The club grounds: building, income, ledger, saves and the summer. */

import { describe, expect, it } from 'vitest';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { ledgerOf, openingBalance } from '../src/game/ledger';
import { build, groundsRate } from '../src/game/grounds';
import { balance, FACILITIES, groundsOf, marketOf } from '../src/game/market';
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
const play = (s: Season, n: number): Season => {
  for (let i = 0; i < n; i++) {
    const f = next(s);
    s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
  }
  return s;
};

describe('grounds', () => {
  it('builds on free plots only, charges the cost and shows in the ledger', () => {
    const s = fresh();
    const before = balance(s, s.sides[0].id);
    const b = ok(build(s, 2, 'shop')).season;
    expect(balance(b, b.sides[0].id)).toBe(before - FACILITIES.shop.cost);
    expect(groundsOf(b)).toEqual([{ plot: 2, kind: 'shop' }]);
    expect(build(b, 2, 'hotel').ok).toBe(false);
    expect(build(b, 99, 'hotel').ok).toBe(false);
    expect(build(b, 3, 'castle' as never).ok).toBe(false);
    expect(ledgerOf(b).some((e) => e.category === 'Grounds building')).toBe(true);
    expect(openingBalance(b)).toBe(before);
    const poor = { ...s, market: { ...marketOf(s), budgets: { ...marketOf(s).budgets, [s.sides[0].id]: 10 } } };
    expect(build(poor, 0, 'hotel').ok).toBe(false);
    expect(() => validateSave(JSON.parse(JSON.stringify(b)))).not.toThrow();
  });
  it('pays per fixture after opening, reconciles with the ledger, and survives the summer', () => {
    const start = fresh();
    const wealthy = { ...start, market: { ...marketOf(start), budgets: { ...marketOf(start).budgets, [start.sides[0].id]: 1e6 } } };
    let s = ok(build(wealthy, 0, 'hotel')).season;
    const base = balance(wealthy, wealthy.sides[0].id);
    s = play(s, 4);
    expect(groundsRate(s)).toBe(FACILITIES.hotel.income);
    expect(ledgerOf(s).filter((e) => e.category === 'Club grounds').length).toBeGreaterThan(0);
    expect(openingBalance(s)).toBe(base);
    while (s.log.length < 12) s = play(s, 1);
    const n = rollover(s);
    expect(groundsOf(n)).toEqual([{ plot: 0, kind: 'hotel' }]);
    expect(() => validateSave(JSON.parse(JSON.stringify(n)))).not.toThrow();
    expect(() => validateSave(JSON.parse(JSON.stringify({ ...n, market: { ...marketOf(n), grounds: [{ plot: 99, kind: 'hotel' }] } })))).toThrow();
  });
});
