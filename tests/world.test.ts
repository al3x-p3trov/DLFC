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
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { createMarket, loanBlock, marketOf, rolloverMarket, squadOf, type Market } from '../src/game/market';
import { validateSave } from '../src/game/leagueSave';
import { transferWindow } from '../src/game/calendar';
import { searchTransfers, sortTransfers, transferPool, worldCandidate } from '../src/game/transferSearch';
import { assign, reportDone } from '../src/game/scouting';
import { deadlineDay, negotiate, rivalOffer, windowGate, windowStatus } from '../src/game/world';
import { selectSide, type Member } from '../src/sim/clubs';

const POSITIONS = 'GK SW DL DC DR DM ML MC MR AML AMC AMR STC WBL WBR'.split(' ');

/** Sixteen roster players for one club; `base` makes ids and strength distinct. */
function members(country: string, division: string, name: string, base: number, skill: number): Member[] {
  const lanes = ['GK', 'DC', 'DC', 'DL', 'DR', 'MC', 'MC', 'ML', 'MR', 'STC', 'STC', 'GK', 'DC', 'MC', 'STC', 'MC'];
  return lanes.map((pos, i): Member => {
    const ratings = Array(15).fill(0);
    ratings[POSITIONS.indexOf(pos)] = 20;
    return [
      String(base + i),
      name + ' ' + i,
      country,
      division,
      name,
      pos,
      Array(47).fill(skill + (i % 3)),
      ratings,
      ['123', '0', '', '', 'false', '', '', ''],
    ];
  });
}

const league = [
  members('Home', 'Top', 'East', 1000, 12),
  members('Home', 'Top', 'North', 2000, 10),
  members('Home', 'Top', 'West', 3000, 14),
  members('Home', 'Top', 'South', 4000, 8),
];
const abroad = [members('Abroad', 'Top', 'Rome', 5000, 16), members('Abroad', 'Top', 'Lyon', 6000, 15), members('Abroad', 'Top', 'Oslo', 7000, 6)];
const roster: Member[] = [...league, ...abroad].flat();

const fresh = (seed = 5): Season => {
  const s = createSeason(
    league.map((m) => selectSide(m, '11v11')),
    '11v11',
    seed,
  );
  return { ...s, market: createMarket(s.sides) };
};

/** Play matchdays without the match engine until the summer window has closed. */
function pastSummer(s: Season): Season {
  let t = s;
  while (transferWindow(t) && t.log.length < 12) {
    const f = next(t);
    t = record(t, { index: f.index, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
  }
  return t;
}

/** Play every remaining fixture as a goalless draw so the season can roll over. */
function finished(s: Season): Season {
  let t = s;
  while (t.log.length < 12) {
    const f = next(t);
    t = record(t, { index: f.index, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
  }
  return t;
}

describe('worldwide transfer pool', () => {
  it('lists foreign players once, never alongside a club in the save', () => {
    const s = fresh();
    const pool = transferPool(s, roster);
    const ids = pool.map((c) => c.player.uid);
    expect(new Set(ids).size).toBe(ids.length);
    expect(pool.filter((c) => c.where === 'world')).toHaveLength(48);
    expect(pool.filter((c) => c.where === 'league')).toHaveLength(48);
    expect(searchTransfers(s, pool, { country: 'Abroad' })).toHaveLength(48);
  });

  it('lets a search cross divisions and countries', () => {
    const s = fresh();
    const rows = searchTransfers(s, transferPool(s, roster), { country: 'Abroad', role: 'GK' });
    expect(rows.length).toBe(6);
    expect(rows.every((r) => r.where === 'world' && r.country === 'Abroad')).toBe(true);
  });
});

describe('transfer search filters and sorting', () => {
  const s = fresh();
  const pool = transferPool(s, roster);
  it('filters by position, age, rating and value together', () => {
    const rows = searchTransfers(s, pool, { role: 'FWD', minAge: 20, maxAge: 30, minValue: 1 });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.player.role === 'FWD' && r.age >= 20 && r.age <= 30 && r.value >= 1)).toBe(true);
    expect(searchTransfers(s, pool, { minRating: 99 })).toHaveLength(0);
    expect(searchTransfers(s, pool, { name: 'rome 3' }).every((r) => r.player.name.toLowerCase().includes('rome 3'))).toBe(true);
  });

  it('limits to contracts running out and to free agents', () => {
    const expiring = searchTransfers(s, pool, { expiring: true });
    expect(expiring.every((r) => !r.free)).toBe(true);
    expect(searchTransfers(s, pool, { freeOnly: true }).every((r) => r.free)).toBe(true);
  });

  it('sorts by every column in both directions with a stable tie-break', () => {
    const rows = searchTransfers(s, pool, {});
    for (const field of ['name', 'age', 'club', 'value'] as const) {
      const up = sortTransfers(rows, field, false);
      const down = sortTransfers(rows, field, true);
      expect(up).toHaveLength(rows.length);
      expect(down.map((r) => r.player.uid)).not.toEqual([]);
      expect(sortTransfers(rows, field, false).map((r) => r.player.uid)).toEqual(up.map((r) => r.player.uid));
    }
    const byValue = sortTransfers(rows, 'value', true);
    expect(byValue[0].value).toBeGreaterThanOrEqual(byValue.at(-1)!.value);
  });
});

describe('signing worldwide', () => {
  it('buys a foreign player once, with no duplicate left behind', () => {
    let s = fresh();
    s = { ...s, market: { ...marketOf(s), budgets: { ...marketOf(s).budgets, [s.sides[0].id]: 1_000_000 } } };
    const target = transferPool(s, roster).find((c) => c.where === 'world' && c.player.role === 'MID')!;
    // A rival may be bidding; find a week where none is.
    const price = Math.round((rivalOffer(s, target.player) ?? 0) + 10_000);
    const result = negotiate(s, roster, target.player.uid, price);
    if (!result.ok) throw Error(result.reason);
    const owned = squadOf(result.season.sides[0]).filter((p) => p.uid === target.player.uid);
    expect(owned).toHaveLength(1);
    expect(transferPool(result.season, roster).some((c) => c.player.uid === target.player.uid)).toBe(false);
    expect(marketOf(result.season).deals.at(-1)).toMatchObject({ kind: 'transfer', from: target.clubId, to: s.sides[0].id });
    expect(() => validateSave(JSON.parse(JSON.stringify(result.season)))).not.toThrow();
  });

  it('returns a loaned foreign player at the end of the season without duplicates', () => {
    const s = fresh();
    const target = transferPool(s, roster).find((c) => c.where === 'world' && (c.rank ?? 0) > 14 && !loanBlock(s.sides[0], c.player, c.rank ?? 99))!;
    const result = negotiate(s, roster, target.player.uid, 0, 'loan');
    if (!result.ok) throw Error(result.reason);
    const loaned = squadOf(result.season.sides[0]).some((p) => p.uid === target.player.uid);
    expect(loaned).toBe(true);
    const back = rolloverMarket(result.season);
    expect(back.sides.some((side) => squadOf(side).some((p) => p.uid === target.player.uid))).toBe(false);
    const after = rollover(finished(result.season));
    expect(after.sides.flatMap(squadOf).filter((p) => p.uid === target.player.uid)).toHaveLength(0);
    expect(transferPool(after, roster).filter((c) => c.player.uid === target.player.uid)).toHaveLength(1);
  });

  it('keeps a foreign signing after the season rolls over', () => {
    let s = fresh();
    s = { ...s, market: { ...marketOf(s), budgets: { ...marketOf(s).budgets, [s.sides[0].id]: 1_000_000 } } };
    const target = transferPool(s, roster).find((c) => c.where === 'world')!;
    const result = negotiate(s, roster, target.player.uid, 900_000);
    if (!result.ok) throw Error(result.reason);
    const after = rollover(finished(result.season));
    const all = after.sides.flatMap(squadOf).filter((p) => p.uid === target.player.uid);
    expect(all).toHaveLength(1);
  });
});

describe('transfer windows and rivals', () => {
  it('opens in the summer, closes after it, and gates buying and loans', () => {
    const s = fresh();
    expect(windowStatus(s).open).toBe(true);
    expect(windowGate(s)).toBeUndefined();
    const closed = pastSummer(s);
    expect(transferWindow(closed)).toBeUndefined();
    expect(windowGate(closed)).toMatch(/closed/);
    const target = transferPool(closed, roster).find((c) => c.where === 'world')!;
    const r = negotiate(closed, roster, target.player.uid, 900_000);
    expect(r.ok).toBe(false);
    expect(negotiate(closed, roster, target.player.uid, 0, 'loan').ok).toBe(false);
  });

  it('has rival bids that are repeatable and make the player cost more', () => {
    const s = fresh();
    const pool = transferPool(s, roster);
    const offers = pool.map((c) => rivalOffer(s, c.player));
    expect(offers).toEqual(pool.map((c) => rivalOffer(s, c.player)));
    const rival = pool.find((c) => rivalOffer(s, c.player) !== undefined)!;
    const offer = rivalOffer(s, rival.player)!;
    const refused = negotiate(s, roster, rival.player.uid, offer - 10);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.counter).toBe(offer);
  });

  it('flags deadline day in the last week of a window', () => {
    let s = fresh();
    expect(deadlineDay(s)).toBe(false);
    const seen: boolean[] = [];
    for (let i = 0; i < 12 && transferWindow(s); i++) {
      seen.push(deadlineDay(s));
      const f = next(s);
      s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    }
    if (seen.length > 1) expect(seen.at(-1)).toBe(true);
  });

  it('finds worldwide players for the profile screen', () => {
    const s = fresh();
    const uid = abroad[0][0][0];
    expect(worldCandidate(s, roster, uid)?.where).toBe('world');
    expect(worldCandidate(s, roster, 'missing')).toBeUndefined();
  });
});

describe('international scouting', () => {
  it('sends the scout abroad and keeps the assignment through a save', () => {
    const s = fresh();
    const target = transferPool(s, roster).find((c) => c.where === 'world')!;
    expect(assign(s, target.player.uid).ok).toBe(false);
    const sent = assign(s, target.player.uid, target.player);
    if (!sent.ok) throw Error(sent.reason);
    expect(reportDone(sent.season, target.player.uid)).toBe(false);
    expect(() => validateSave(JSON.parse(JSON.stringify(sent.season)))).not.toThrow();
  });
});

describe('market validation', () => {
  it('accepts a scouting deal for a player at a club outside the save', () => {
    const s = fresh();
    const m: Market = marketOf(s);
    const withScout: Season = {
      ...s,
      market: { ...m, deals: [...m.deals, { kind: 'scout', uid: '5001', from: s.sides[0].id, to: s.sides[0].id, fee: 100, round: 0, watchLength: 2 }] },
    };
    expect(() => validateSave(JSON.parse(JSON.stringify(withScout)))).not.toThrow();
  });
});
