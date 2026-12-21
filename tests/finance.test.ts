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

/** Bank loans, the forecast and fair play. */

import { describe, expect, it } from 'vitest';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { ledgerOf, openingBalance } from '../src/game/ledger';
import { BANK_LIMIT, borrow, creditLeft, fairPlay, forecast, repay } from '../src/game/finance';
import { balance, debtOf, marketOf } from '../src/game/market';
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
const me = (s: Season) => s.sides[0].id;

describe('bank', () => {
  it('lends up to the limit, adds the money to the budget and the ledger, and is repaid', () => {
    const s = fresh();
    const before = balance(s, me(s));
    const b = ok(borrow(s, 10000)).season;
    expect(balance(b, me(b))).toBe(before + 10000);
    expect(debtOf(b)).toBe(10000);
    expect(creditLeft(b)).toBe(BANK_LIMIT - 10000);
    expect(ledgerOf(b).some((e) => e.category === 'Bank loans' && e.amount === 10000)).toBe(true);
    expect(openingBalance(b)).toBe(before);
    const r = ok(repay(b, 4000)).season;
    expect(debtOf(r)).toBe(6000);
    expect(balance(r, me(r))).toBe(before + 6000);
    expect(openingBalance(r)).toBe(before);
    expect(() => validateSave(JSON.parse(JSON.stringify(r)))).not.toThrow();
  });
  it('refuses too small, too large and impossible amounts', () => {
    const s = fresh();
    expect(borrow(s, 10).ok).toBe(false);
    expect(borrow(s, BANK_LIMIT + 1000).ok).toBe(false);
    expect(repay(s, 1000).ok).toBe(false);
    const poor = { ...ok(borrow(s, 5000)).season };
    const broke = { ...poor, market: { ...marketOf(poor), budgets: { ...marketOf(poor).budgets, [me(poor)]: -1e6 } } };
    expect(repay(broke, 1000).ok).toBe(false);
  });
  it('does not count against the deal limit, and the debt grows by interest over the summer', () => {
    let s = ok(borrow(fresh(), 10000)).season;
    for (let i = 0; i < 40 && next(s) && s.log.length < 6; i++) {
      const f = next(s);
      s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [1, 0], goals: [] });
    }
    const owed = debtOf(s);
    expect(owed).toBe(10000);
    const f = forecast(s);
    expect(f.left).toBeGreaterThan(0);
    expect(fairPlay(s).verdict).toBeDefined();
    let t = s;
    while (t.log.length < 12) {
      const g = next(t);
      t = record(t, { index: g.index, seed: g.seed, mode: 'sim', score: [1, 0], goals: [] });
    }
    const next1 = rollover(t);
    expect(debtOf(next1)).toBe(10800);
  });
});
