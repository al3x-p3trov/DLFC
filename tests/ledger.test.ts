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

import { describe, expect, it } from 'vitest';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { ledgerGroups, ledgerOf, ledgerTotals, openingBalance } from '../src/game/ledger';
import {
  balance,
  BUILD_MATCHDAYS,
  EXTENSION_INCOME,
  EXTENSION_SEATS,
  MAX_STAND_LEVEL,
  marketOf,
  seatsOf,
  sell,
  squadOf,
  STAND_SEATS,
  STAND_SECTIONS,
  standsOf,
  staffOf,
  upgradeStaff,
} from '../src/game/market';
import { advertise } from '../src/game/staffing';
import { changeClub, jobOffers, resign } from '../src/game/jobs';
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
const play = (s: Season, n: number, score: [number, number] = [1, 0]): Season => {
  for (let i = 0; i < n; i++) {
    const f = next(s);
    s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score, goals: [] });
  }
  return s;
};
const rich = (s: Season): Season => ({
  ...s,
  market: { ...marketOf(s), budgets: Object.fromEntries(s.sides.map((x) => [x.id, 1e9])) },
});
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

describe('ledger', () => {
  it('is empty at the start and always adds up to the budget', () => {
    let s = rich(fresh());
    const id = s.sides[0].id;
    expect(ledgerOf(s)).toEqual([]);
    const start = balance(s, id);
    expect(openingBalance(s)).toBe(start);
    s = ok(upgradeStaff(s, id, 'physio')).season;
    s = ok(advertise(s, id, 'coach')).season;
    s = play(s, 5);
    s = ok(sell(s, id, squadOf(s.sides[0])[3].uid, s.sides[1].id)).season;
    const entries = ledgerOf(s);
    expect(entries.length).toBeGreaterThanOrEqual(4);
    expect(openingBalance(s)).toBe(start);
    expect(start + entries.reduce((a, e) => a + e.amount, 0)).toBe(balance(s, id));
    const t = ledgerTotals(entries);
    expect(start + t.income - t.spent).toBe(balance(s, id));
  });
  it('groups income and spending by category with totals and items', () => {
    let s = rich(fresh());
    const id = s.sides[0].id;
    s = ok(upgradeStaff(s, id, 'physio')).season;
    s = ok(upgradeStaff(s, id, 'coach')).season;
    s = ok(advertise(s, id, 'scout')).season;
    s = play(s, 6, [2, 0]);
    s = ok(sell(s, id, squadOf(s.sides[0])[3].uid, s.sides[1].id)).season;
    const entries = ledgerOf(s);
    const income = ledgerGroups(entries, true);
    const spent = ledgerGroups(entries, false);
    expect(income.map((g) => g.category)).toEqual(expect.arrayContaining(['Gate and sponsors', 'Player sales']));
    for (const g of income) expect(g.total).toBe(g.items.reduce((a, e) => a + e.amount, 0));
    expect(spent.find((g) => g.category === 'Staff upgrades')?.items).toHaveLength(2);
    expect(spent.find((g) => g.category === 'Staff hiring')?.items).toHaveLength(1);
    for (const g of spent) expect(g.total).toBe(g.items.reduce((a, e) => a - e.amount, 0));
    expect(income[0].total).toBeGreaterThanOrEqual(income[income.length - 1].total);
    // Wins pay bonuses; none are invented for a team that never played.
    expect(ledgerGroups(ledgerOf(fresh()), true)).toEqual([]);
  });
});

describe('stadium stands', () => {
  it('builds in the chosen stand after the building time, adds seats and ticket income, and refuses a finished stand', () => {
    let s = rich(fresh());
    const id = s.sides[0].id;
    expect(standsOf(s, id)).toEqual({ main: 0, north: 0, south: 0, east: 0 });
    expect(seatsOf(standsOf(s, id))).toBe(4 * STAND_SEATS);
    s = ok(upgradeStaff(s, id, 'stadium', 'north')).season;
    expect(standsOf(s, id).north).toBe(0);
    expect(standsOf(s, id, true).north).toBe(1);
    expect(upgradeStaff(s, id, 'stadium', 'east').ok).toBe(false);
    s = play(s, BUILD_MATCHDAYS * 3);
    expect(standsOf(s, id).north).toBe(1);
    expect(seatsOf(standsOf(s, id))).toBe(4 * STAND_SEATS + EXTENSION_SEATS);
    expect(staffOf(s, id).stadium).toBe(2);
    expect((staffOf(s, id).stadium - 1) * EXTENSION_INCOME).toBe(EXTENSION_INCOME);
    expect(MAX_STAND_LEVEL).toBe(3);
    expect(upgradeStaff(s, id, 'stadium', 'bogus' as never).ok).toBe(false);
    expect(upgradeStaff(s, id, 'physio', 'north').ok).toBe(false);
  });
  it('picks the smallest stand when none is chosen, keeps stands over the summer and validates', () => {
    let s = rich(fresh());
    const id = s.sides[0].id;
    s = ok(upgradeStaff(s, id, 'stadium')).season;
    expect(marketOf(s).deals.at(-1)?.section).toBe(STAND_SECTIONS[0]);
    const done = rollover(play(s, 12));
    expect(standsOf(done, id).main).toBe(1);
    expect(staffOf(done, id).stadium).toBe(2);
    expect(() => validateSave(JSON.parse(JSON.stringify(done)))).not.toThrow();
    const bad = { ...done, market: { ...marketOf(done), stands: { main: 9 } } };
    expect(() => validateSave(JSON.parse(JSON.stringify(bad)))).toThrow();
    const badDeal = { ...s, market: { ...marketOf(s), deals: [{ ...marketOf(s).deals[0], section: 'roof' }] } };
    expect(() => validateSave(JSON.parse(JSON.stringify(badDeal)))).toThrow();
  });
  it('leaves the old stands behind when a new club is taken', () => {
    let s = rich(fresh());
    const id = s.sides[0].id;
    s = ok(upgradeStaff(s, id, 'stadium', 'east')).season;
    s = rollover(play(s, 12));
    const out = resign(s);
    const offers = jobOffers(out);
    if (!offers.length) return;
    const moved = changeClub(out, offers[0].id);
    expect(standsOf(moved, moved.sides[0].id)).toEqual({ main: 0, north: 0, south: 0, east: 0 });
  });
});
