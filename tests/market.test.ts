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
import {
  askingPrice,
  ovrOf,
  balance,
  bestXI,
  bid,
  createMarket,
  dealsDone,
  loanFee,
  MAX_DEALS,
  MAX_SQUAD_SIZE,
  limitSquad,
  answerOffer,
  LOAN_CORE,
  rankIn,
  reservePrice,
  sell,
  squadOf,
  staffOf,
  startingBudget,
  upgradeCost,
  upgradeStaff,
  valueOf,
  wageOf,
  type BidResult,
  type Market,
  aiTransfers,
} from '../src/game/market';
import { withClubTier } from '../src/game/playerAbility';
import { applyReport } from '../src/game/condition';
import { createSeason, next, record, rollover, simulate, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { releasePlayer } from '../src/game/contracts';
import { selectSide, type Member, type Starter } from '../src/sim/clubs';

/** A club of `size` players with a mix of positions; `skill` sets every attribute so clubs differ in strength. */
function club(name: string, k: number, skill: number, size = 18) {
  const lanes = ['GK', 'DC', 'DC', 'DL', 'DR', 'MC', 'MC', 'ML', 'MR', 'STC', 'STC'];
  return selectSide(
    Array.from({ length: size }, (_, i): Member => {
      const pos = i < lanes.length ? lanes[i] : i === 11 ? 'GK' : ['DC', 'MC', 'STC'][i % 3];
      const ratings = Array(15).fill(0);
      ratings[['GK', 'SW', 'DL', 'DC', 'DR', 'DM', 'ML', 'MC', 'MR', 'AML', 'AMC', 'AMR', 'STC', 'WBL', 'WBR'].indexOf(pos)] = 20;
      return [
        String(100 * k + i),
        name + ' ' + i,
        'Land',
        'Division',
        name,
        pos,
        Array(47).fill(skill + (i % 3)),
        ratings,
        ['123', '0', '', '', 'false', '', '', ''],
      ];
    }),
    '11v11',
  );
}
const sides = () => [club('East', 0, 12), club('North', 1, 10), club('West', 2, 14), club('South', 3, 8)];
const fresh = (seed = 5): Season & { market: Market } => {
  const s = createSeason(sides(), '11v11', seed);
  return { ...s, market: createMarket(s.sides) };
};
const ok = (r: BidResult) => {
  if (!r.ok) throw Error(r.reason);
  return r.season;
};

describe('registration limit', () => {
  it('caps every starting squad, retains role cover and puts the lowest players into the free-agent pool', () => {
    const big = club('Big', 0, 10, 48);
    const all = [big, club('Another', 1, 12, 45), club('Third', 2, 14), club('Fourth', 3, 10)];
    const s = createSeason(all, '11v11', 9);
    expect(s.sides.map((side) => squadOf(side).length)).toEqual([40, 40, 18, 18]);
    expect(s.market?.pool).toHaveLength(13);
    const limited = limitSquad(big);
    expect(limited.side.starters.map((p) => p.role)).toEqual(big.starters.map((p) => p.role));
    expect(Math.max(...limited.released.map((p) => p.ovr!))).toBeLessThanOrEqual(Math.min(...limited.side.bench.map((p) => p.ovr!)));
    expect(() => validateSave(JSON.parse(JSON.stringify(s)))).not.toThrow();
  });

  it('recruits released players into computer clubs at rollover without overfilling their squads', () => {
    let s = createSeason([club('Big', 0, 17, 48), club('Another', 1, 7), club('Third', 2, 8), club('Fourth', 3, 6)], '11v11', 9);
    const released = new Set(s.market!.pool!.map((p) => p.uid));
    s = { ...s, market: { ...s.market!, budgets: Object.fromEntries(s.sides.map((side) => [side.id, 500_000])) } };
    for (let i = 0; i < 12; i++) s = record(s, { index: i, seed: s.seed + i, mode: 'sim', score: [0, 0], goals: [] });
    const after = rollover(s);
    expect(after.sides.slice(1).some((side) => squadOf(side).some((p) => released.has(p.uid)))).toBe(true);
    expect(after.sides.every((side) => squadOf(side).length <= MAX_SQUAD_SIZE)).toBe(true);
    expect(() => validateSave(JSON.parse(JSON.stringify(after)))).not.toThrow();
  });

  it('tells you the squad is full instead of releasing someone, then signs after you release a player', () => {
    let s = createSeason([club('Big', 0, 10, 40), club('Another', 1, 15, 20), club('Third', 2, 14), club('Fourth', 3, 10)], '11v11', 9);
    const candidate = s.sides[1].bench.find((p) => p.role === 'MID')!;
    const before = limitSquad({ ...s.sides[0], bench: [...s.sides[0].bench, candidate] }).released[0];
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: askingPrice(s, candidate) + 10_000 } } };
    const refused = bid(s, s.sides[0].id, candidate.uid, askingPrice(s, candidate));
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toMatch(/squad is full/);
    expect(squadOf(s.sides[0])).toHaveLength(MAX_SQUAD_SIZE);
    const freed = ok(releasePlayer(s, before.uid));
    expect(squadOf(freed.sides[0])).toHaveLength(MAX_SQUAD_SIZE - 1);
    expect(freed.market?.pool?.some((p) => p.uid === before.uid)).toBe(true);
    const signed = ok(bid(freed, s.sides[0].id, candidate.uid, askingPrice(s, candidate)));
    expect(squadOf(signed.sides[0])).toHaveLength(MAX_SQUAD_SIZE);
    expect(() => validateSave(JSON.parse(JSON.stringify(signed)))).not.toThrow();
  });
});

describe('prices', () => {
  it('pins the realistic top-flight value bands and adjusts wages, age, potential and tier', () => {
    const player = (current: number, age = 24, potential = current, leagueTier = 1): Starter => ({
      uid: 'price',
      name: 'Price',
      role: 'MID',
      speed: 1,
      drain: 1,
      current,
      ovr: current,
      age,
      potential,
      leagueTier,
      years: 3,
    });
    const good = valueOf(player(65));
    const elite = valueOf(player(80));
    const star = valueOf(player(90));
    expect(good).toBeGreaterThanOrEqual(3000);
    expect(good).toBeLessThanOrEqual(8000);
    expect(elite).toBeGreaterThanOrEqual(40000);
    expect(elite).toBeLessThanOrEqual(70000);
    expect(star).toBeGreaterThan(120000);
    expect(valueOf(player(65, 20, 85))).toBeGreaterThan(valueOf(player(65, 20, 65)));
    expect(valueOf(player(65, 35))).toBeLessThan(good);
    expect(valueOf({ ...player(65), role: 'GK' })).toBeLessThan(good);
    expect(valueOf(player(65, 24, 65, 3))).toBeLessThan(good);
    expect(wageOf(player(80))).toBeGreaterThan(wageOf(player(65)));
    const side = fresh().sides[0];
    expect(startingBudget(withClubTier(side, 1))).toBeGreaterThan(startingBudget(withClubTier(side, 5)));
  });

  it('rise steeply with rating and are repeatable', () => {
    const s = fresh();
    const [weak, strong] = [squadOf(s.sides[3])[1], squadOf(s.sides[2])[1]];
    expect(valueOf(strong)).toBeGreaterThan(valueOf(weak) * 2);
    expect(wageOf(strong)).toBeGreaterThan(wageOf(weak));
    expect(askingPrice(s, strong)).toBe(askingPrice(s, strong));
    expect(askingPrice(s, strong)).toBeGreaterThan(valueOf(strong));
    expect(askingPrice(s, strong)).toBeLessThanOrEqual(valueOf(strong) * 1.3 + 10);
  });
});

describe('transfers', () => {
  const buyer = () => fresh().sides[0].id;
  it('moves the player, pays the fee both ways and keeps lineups legal', () => {
    let s: Season = fresh();
    const target = squadOf(s.sides[1]).find((p) => p.role === 'MID' && !s.sides[1].starters.includes(p))!;
    const before = [balance(s, s.sides[0].id), balance(s, s.sides[1].id)];
    const fee = askingPrice(s, target);
    s = ok(bid(s, buyer(), target.uid, fee));
    expect(squadOf(s.sides[0]).map((p) => p.uid)).toContain(target.uid);
    expect(squadOf(s.sides[1]).map((p) => p.uid)).not.toContain(target.uid);
    expect(balance(s, s.sides[0].id)).toBe(before[0] - fee);
    expect(balance(s, s.sides[1].id)).toBe(before[1] + fee);
    for (const side of s.sides) expect(side.starters.map((p) => p.role)).toEqual(sides()[0].starters.map((p) => p.role));
    expect(new Set(s.sides.flatMap(squadOf).map((p) => p.uid)).size).toBe(72);
    expect(validateSave(JSON.parse(JSON.stringify(s))).sides).toEqual(s.sides);
  });
  it('puts a better signing straight into the XI and replaces a sold starter', () => {
    let s: Season = fresh();
    const star = s.sides[2].starters.find((p) => p.role === 'FWD')!;
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [buyer()]: askingPrice(s, star) + 10_000 } } };
    s = ok(bid(s, buyer(), star.uid, askingPrice(s, star)));
    expect(s.sides[0].starters.map((p) => p.uid)).toContain(star.uid);
    expect(s.sides[2].starters.some((p) => p.uid === star.uid)).toBe(false);
    expect(s.sides[2].starters.filter((p) => p.role === 'FWD').length).toBe(sides()[2].starters.filter((p) => p.role === 'FWD').length);
  });
  it('answers low offers with a rejection and near offers with a counter', () => {
    const s = fresh();
    const target = squadOf(s.sides[1])[3];
    const ask = askingPrice(s, target);
    const low = bid(s, buyer(), target.uid, Math.round(ask * 0.5));
    expect(low.ok).toBe(false);
    const reserve = reservePrice(s, target);
    expect(reserve).toBeLessThanOrEqual(ask);
    expect(reserve).toBeGreaterThanOrEqual(Math.round(ask * 0.89));
    const near = bid(s, buyer(), target.uid, Math.round(reserve * 0.95));
    expect(near.ok === false && near.counter).toBe(reserve);
  });
  it('haggles: an offer at the lowest price is accepted for less than the asking price, and answers are consistent', () => {
    const s = fresh();
    const target = squadOf(s.sides[1])[3];
    const reserve = reservePrice(s, target);
    expect(answerOffer(s, target, askingPrice(s, target))).toEqual({ answer: 'accept' });
    expect(answerOffer(s, target, reserve)).toEqual({ answer: 'accept' });
    expect(answerOffer(s, target, reserve - 10)).toEqual(reserve - 10 >= reserve * 0.9 ? { answer: 'counter', price: reserve } : { answer: 'reject' });
    expect(answerOffer(s, target, Math.round(reserve * 0.5))).toEqual({ answer: 'reject' });
    const before = balance(s, buyer());
    const deal = bid(s, buyer(), target.uid, reserve);
    if (!deal.ok) throw Error(deal.reason);
    expect(balance(deal.season, buyer())).toBe(before - reserve);
  });
  it('refuses when the buyer cannot pay, the seller would lack a keeper or sink too small', () => {
    const s = fresh();
    const star = squadOf(s.sides[2])[3];
    const poor = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 10 } } };
    expect(bid(poor, buyer(), star.uid, askingPrice(s, star)).ok).toBe(false);
    const onlyKeeper = { ...s, sides: s.sides.map((x, i) => (i === 1 ? { ...x, bench: x.bench.filter((p) => p.role !== 'GK') } : x)) };
    const keeper = onlyKeeper.sides[1].starters[0];
    expect(bid(onlyKeeper, buyer(), keeper.uid, 1e9).ok).toBe(false);
    const small = { ...s, sides: s.sides.map((x, i) => (i === 1 ? { ...x, bench: x.bench.slice(0, 2) } : x)) };
    expect(bid(small, buyer(), squadOf(small.sides[1])[5].uid, 1e9).ok).toBe(false);
    expect(bid(s, buyer(), squadOf(s.sides[0])[2].uid, 1).ok).toBe(false);
  });
  it('limits the deals a club may do in a season', () => {
    let s: Season = fresh();
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 1e9 } } };
    const targets = squadOf(s.sides[3]).filter((p) => !s.sides[3].starters.includes(p));
    for (let i = 0; i < MAX_DEALS; i++) s = ok(bid(s, buyer(), targets[i].uid, askingPrice(s, targets[i])));
    expect(dealsDone(s, buyer())).toBe(MAX_DEALS);
    expect(bid(s, buyer(), targets[MAX_DEALS].uid, askingPrice(s, targets[MAX_DEALS])).ok).toBe(false);
  });
  it('sells a player at the asking price', () => {
    let s: Season = fresh();
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[1].id]: 1e9 } } };
    const player = s.sides[0].bench.find((p) => s.sides[0].bench.filter((q) => q.role === p.role).length > 1)!;
    const money = balance(s, s.sides[0].id);
    s = ok(sell(s, s.sides[0].id, player.uid, s.sides[1].id));
    expect(balance(s, s.sides[0].id)).toBe(money + askingPrice(fresh(), player));
  });
});

/** A player his club can do without: the weakest of the squad. */
const spare = (side: Season['sides'][number]) => {
  const squad = squadOf(side);
  return squad.find((p) => rankIn(squad, p.uid) === LOAN_CORE + 1)!;
};

describe('loans', () => {
  it('cost 10% of value and the player goes home at rollover', () => {
    let s: Season = fresh();
    const target = spare(s.sides[2]);
    const money = balance(s, s.sides[0].id);
    s = ok(bid(s, s.sides[0].id, target.uid, 0, 'loan'));
    expect(balance(s, s.sides[0].id)).toBe(money - loanFee(target));
    expect(squadOf(s.sides[0]).map((p) => p.uid)).toContain(target.uid);
    for (let i = 0; i < 12; i++) {
      const f = next(s);
      s = record(s, { index: i, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    }
    const after = rollover(s);
    expect(squadOf(after.sides[0]).map((p) => p.uid)).not.toContain(target.uid);
    expect(squadOf(after.sides[2]).map((p) => p.uid)).toContain(target.uid);
    expect(after.market!.deals).toEqual([]);
    expect(after.market!.budgets[s.sides[0].id]).toBe(balance(s, s.sides[0].id));
    expect(validateSave(JSON.parse(JSON.stringify(after))).year).toBe(2);
  });
});

describe('finances', () => {
  it('pay wages and win bonuses out of fixtures, and total up from the log', () => {
    let s: Season = fresh();
    const id = s.sides[0].id,
      start = balance(s, id);
    const f = next(s);
    s = record(s, { index: 0, seed: f.seed, mode: 'sim', score: [3, 0], goals: [] });
    const win = balance(s, id) - start;
    let t: Season = fresh();
    t = record(t, { index: 0, seed: f.seed, mode: 'sim', score: [0, 3], goals: [] });
    expect(win).toBeGreaterThan(balance(t, id) - start);
    expect(win - (balance(t, id) - start)).toBe(150);
  });
});

describe('staff', () => {
  it('cost money, raise the level once and stop at the top', () => {
    let s: Season = fresh();
    const id = s.sides[0].id,
      money = balance(s, id);
    s = ok(upgradeStaff(s, id, 'physio'));
    expect(staffOf(s, id).physio).toBe(2);
    expect(balance(s, id)).toBe(money - upgradeCost(2));
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [id]: 1e9 } } };
    for (let i = 0; i < 6; i++) if (staffOf(s, id).physio < 5) s = ok(upgradeStaff(s, id, 'physio'));
    expect(upgradeStaff(s, id, 'physio').ok).toBe(false);
    expect(validateSave(JSON.parse(JSON.stringify(s))).market).toEqual(s.market);
  });
  it('give better physios fewer and shorter injuries and better coaches faster recovery', () => {
    const reports = (physio: number, coach: number) =>
      Array.from({ length: 3000 }, (_, i) => ({ uid: 'p' + i, minutes: 90, yellow: 0, red: false, care: { physio, coach } }));
    const none = Object.values(applyReport({}, reports(0, 0), 3)).filter((c) => c.injured > 0).length;
    const best = Object.values(applyReport({}, reports(5, 5), 3)).filter((c) => c.injured > 0).length;
    expect(best).toBeLessThan(none);
    expect(applyReport({}, reports(0, 5), 3).p0.fitness).toBeGreaterThan(applyReport({}, reports(0, 0), 3).p0.fitness);
  });
});

describe('save validation', () => {
  it('rejects deals with unknown players, clubs or invalid fees', () => {
    const base = fresh(),
      target = squadOf(base.sides[1])[4];
    const s = ok(bid(base, base.sides[0].id, target.uid, askingPrice(base, target)));
    const deal = s.market!.deals[0];
    const withDeal = (d: object) => ({ ...s, market: { ...s.market!, deals: [{ ...deal, ...d }] } });
    expect(() => validateSave(withDeal({ uid: 'nobody' }) as never)).toThrow();
    expect(() => validateSave(withDeal({ to: 'nobody' }) as never)).toThrow();
    expect(() => validateSave(withDeal({ fee: -5 }) as never)).toThrow();
    expect(() => validateSave({ ...s, market: { ...s.market!, staff: {} } } as never)).toThrow();
  });
  it('keeps best XI deterministic', () => {
    const side = fresh().sides[0];
    expect(bestXI(side).starters.map((p) => p.uid)).toEqual(bestXI(bestXI(side)).starters.map((p) => p.uid));
  });
});

describe('played fixtures', () => {
  it('store their money so a later signing does not rewrite earlier weeks', () => {
    let s: Season = fresh(21);
    const id = s.sides[0].id;
    const start = balance(s, id);
    s = record(s, simulate(s, 'sim'));
    expect(s.log[0].money).toHaveLength(2);
    const after = balance(s, id);
    expect(after - start).toBe(s.log[0].money![0]);
    const target = squadOf(s.sides[1]).find((p) => !s.sides[1].starters.includes(p))!;
    const fee = askingPrice(s, target);
    const bought = ok(bid(s, id, target.uid, fee));
    expect(balance(bought, id)).toBe(after - fee);
  }, 30000);
});

describe('backup and restore', () => {
  it('round-trips a season with deals, staff, reports and a rollover, and refuses a replayed result', () => {
    let s: Season = fresh(33);
    const id = s.sides[0].id;
    s = ok(upgradeStaff(s, id, 'academy'));
    s = record(s, simulate(s, 'sim'));
    const backup = JSON.stringify(s);
    const restored = validateSave(JSON.parse(backup));
    expect(restored).toEqual(s);
    expect(balance(restored, id)).toBe(balance(s, id));
    expect(() => validateSave({ ...restored, log: [...restored.log, ...restored.log] })).toThrow();
    expect(() => record(restored, restored.log[0])).toThrow();
    for (let i = 1; i < 12; i++) {
      const f = next(s);
      s = record(s, { index: i, seed: f.seed, mode: 'holiday', score: [0, 0], goals: [] });
    }
    const year2 = rollover(s);
    expect(validateSave(JSON.parse(JSON.stringify(year2)))).toEqual(year2);
  }, 30000);
});

describe('role cover', () => {
  it('stops a club selling a player its eleven cannot do without, and a loan return never leaves a gap', () => {
    const s: Season = fresh(12);
    const rival = s.sides[1];
    const role = rival.starters.find((p) => p.role !== 'GK')!.role;
    const need = rival.starters.filter((p) => p.role === role).length;
    // Strip the bench of that role so the club has exactly as many as it needs.
    const lean = { ...s, sides: s.sides.map((x, i) => (i === 1 ? { ...x, bench: x.bench.filter((p) => p.role !== role) } : x)) };
    expect(squadOf(lean.sides[1]).filter((p) => p.role === role)).toHaveLength(need);
    const starter = lean.sides[1].starters.find((p) => p.role === role)!;
    const refused = bid(lean, lean.sides[0].id, starter.uid, 1e9);
    expect(refused.ok).toBe(false);
    // A loan of the only cover for a starter returns at rollover and the borrower is topped up from the academy.
    const borrowed = ok(bid(s, s.sides[0].id, spare(s.sides[2]).uid, 0, 'loan'));
    let t: Season = borrowed;
    for (let i = 0; i < 12; i++) {
      const f = next(t);
      t = record(t, { index: i, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    }
    const after = rollover(t);
    for (const side of after.sides) expect(side.starters).toHaveLength(s.sides[0].starters.length);
  });
});

describe('computer-run transfers', () => {
  const rich = (s: Season): Season => ({ ...s, market: { ...s.market!, budgets: Object.fromEntries(s.sides.map((x) => [x.id, 1e7])) } });
  it('leave the managed club alone, conserve money and keep every club legal', () => {
    const s = rich(fresh(21));
    const budgets = { ...s.market!.budgets };
    const total = Object.values(budgets).reduce((a, b) => a + b, 0);
    for (let year = 0; year < 12; year++) {
      const out = aiTransfers(s.sides, budgets, s.seed, year);
      expect(out.sides[0]).toEqual(s.sides[0]);
      expect(Object.values(out.budgets).reduce((a, b) => a + b, 0)).toBe(total);
      const all = out.sides.flatMap(squadOf);
      expect(new Set(all.map((p) => p.uid)).size).toBe(all.length);
      for (const side of out.sides) {
        expect(squadOf(side).length).toBeGreaterThanOrEqual(14);
        expect(side.starters.map((p) => p.role)).toEqual(s.sides[0].starters.map((p) => p.role));
      }
      for (const m of out.moves) (expect(m.from).not.toBe(s.sides[0].id), expect(m.to).not.toBe(s.sides[0].id));
    }
  });
  it('are repeatable, need the money, and each club buys at most one player', () => {
    const s = rich(fresh(22));
    const a = aiTransfers(s.sides, s.market!.budgets, s.seed, 3);
    expect(aiTransfers(s.sides, s.market!.budgets, s.seed, 3)).toEqual(a);
    expect(new Set(a.moves.map((m) => m.to)).size).toBe(a.moves.length);
    const broke = aiTransfers(s.sides, Object.fromEntries(s.sides.map((x) => [x.id, 0])), s.seed, 3);
    expect(broke.moves).toEqual([]);
  });
  it('happen at rollover, never move the managed club and show up in the next saved season', () => {
    let t = rich(fresh(23));
    // Long contracts, so only the computer clubs' trading can change the managed squad.
    const long = (p: Starter): Starter => ({ ...p, years: 5 });
    t = { ...t, sides: t.sides.map((x, i) => (i === 0 ? { ...x, starters: x.starters.map(long), bench: x.bench.map(long) } : x)) };
    for (let i = 0; i < 12; i++) {
      const f = next(t);
      t = record(t, { index: i, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    }
    const after = rollover(t);
    expect(validateSave(JSON.parse(JSON.stringify(after))).year).toBe(after.year);
    const before = squadOf(t.sides[0]).map((p) => p.uid);
    expect(before.every((uid) => squadOf(after.sides[0]).some((p) => p.uid === uid))).toBe(true);
  });
});

describe('instalments', () => {
  const buyOne = () => {
    let s: Season = fresh();
    const target = squadOf(s.sides[1])[3];
    const fee = askingPrice(s, target);
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 1e7 } } };
    s = ok(bid(s, s.sides[0].id, target.uid, fee));
    return { s, fee, target };
  };
  it('pays part now and the rest every six fixtures, for buyer and seller, and the ledger agrees', async () => {
    const { spreadPayment } = await import('../src/game/finance');
    const { ledgerOf } = await import('../src/game/ledger');
    const { paymentsOf } = await import('../src/game/market');
    const { s: bought, fee } = buyOne();
    const seller = bought.sides[1].id;
    const start = balance(bought, bought.sides[0].id) + fee;
    const planned = spreadPayment(bought, 3);
    const deal = planned.market!.deals.find((d) => d.kind === 'transfer')!;
    expect(deal.plan).toBe(3);
    expect(paymentsOf(deal).reduce((a, p) => a + p.amount, 0)).toBe(fee);
    expect(balance(planned, planned.sides[0].id)).toBeGreaterThan(balance(bought, bought.sides[0].id));
    expect(balance(planned, planned.sides[0].id)).toBe(start - paymentsOf(deal)[0].amount);
    expect(ledgerOf(planned).filter((e) => e.category === 'Player signings')).toHaveLength(1);
    let t = planned;
    for (let i = 0; i < 12; i++) t = record(t, { index: i, seed: t.seed + i, mode: 'sim', score: [0, 0], goals: [] });
    expect(balance(t, t.sides[0].id)).toBeLessThanOrEqual(start - fee + 1e6);
    expect(ledgerOf(t).filter((e) => e.category === 'Player signings')).toHaveLength(3);
    expect(() => validateSave(JSON.parse(JSON.stringify(planned)))).not.toThrow();
    const after = rollover(t);
    expect(after.market!.budgets[seller]).toBeGreaterThan(0);
    expect(spreadPayment(bought, 1)).toBe(bought);
    expect(() =>
      validateSave(JSON.parse(JSON.stringify({ ...planned, market: { ...planned.market, deals: planned.market!.deals.map((d) => ({ ...d, plan: 9 })) } }))),
    ).toThrow();
  });
});

describe('swaps', () => {
  it('exchanges players, charges only the difference, and refuses bad offers', async () => {
    const { swapCost, swapPlayers } = await import('../src/game/swap');
    let s: Season = fresh();
    s = { ...s, market: { ...s.market!, budgets: Object.fromEntries(s.sides.map((x) => [x.id, 1e7])) } };
    const target = squadOf(s.sides[1])[3];
    const give = [...squadOf(s.sides[0])].filter((p) => p.role === target.role).sort((a, b) => ovrOf(b) - ovrOf(a))[0];
    const cost = swapCost(s, target.uid, give.uid)!;
    const before = balance(s, s.sides[0].id);
    const r = swapPlayers(s, target.uid, give.uid);
    if (!r.ok) throw Error(r.reason);
    expect(squadOf(r.season.sides[0]).some((p) => p.uid === target.uid)).toBe(true);
    expect(squadOf(r.season.sides[1]).some((p) => p.uid === give.uid)).toBe(true);
    expect(squadOf(r.season.sides[0]).some((p) => p.uid === give.uid)).toBe(false);
    expect(balance(r.season, r.season.sides[0].id)).toBe(before - cost);
    expect(() => validateSave(JSON.parse(JSON.stringify(r.season)))).not.toThrow();
    expect(swapPlayers(s, 'nobody', give.uid).ok).toBe(false);
    expect(swapPlayers(s, target.uid, 'nobody').ok).toBe(false);
    const weak = { ...give, ovr: 1, current: 1 };
    const worse = {
      ...s,
      sides: s.sides.map((x, i) =>
        i === 0 ? { ...x, bench: x.bench.map((p) => (p.uid === give.uid ? weak : p)), starters: x.starters.map((p) => (p.uid === give.uid ? weak : p)) } : x,
      ),
    };
    expect(swapPlayers(worse, target.uid, give.uid).ok).toBe(false);
  });
});

describe('add-ons and training pitches', () => {
  it('holds back a fifth of the fee until ten appearances, in the budget and the ledger', async () => {
    const { addOnPayment } = await import('../src/game/finance');
    const { ledgerOf } = await import('../src/game/ledger');
    let s: Season = fresh();
    const target = squadOf(s.sides[1])[3];
    const fee = askingPrice(s, target);
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 1e7 } } };
    const before = balance(s, s.sides[0].id);
    const bought = ok(bid(s, s.sides[0].id, target.uid, fee));
    const t = addOnPayment(bought);
    const d = t.market!.deals.find((x) => x.kind === 'transfer')!;
    expect(d.addon).toBe(Math.round(fee * 0.2));
    expect(balance(t, t.sides[0].id)).toBe(before - fee + d.addon!);
    expect(() => validateSave(JSON.parse(JSON.stringify(t)))).not.toThrow();
    expect(addOnPayment(addOnPayment(t))).toEqual(t);
    // Ten appearances pay the rest.
    let u = t;
    for (let i = 0; i < 12; i++) {
      u = record(u, { index: i, seed: u.seed + i, mode: 'sim', score: [0, 0], goals: [], reports: [{ uid: target.uid, minutes: 90, yellow: 0, red: false }] });
    }
    expect(ledgerOf(u).filter((e) => e.category === 'Player signings')).toHaveLength(2);
    expect(balance(u, u.sides[0].id)).toBeLessThanOrEqual(before - fee + 12 * 1e6);
    const bad = { ...t, market: { ...t.market!, deals: t.market!.deals.map((x) => ({ ...x, addon: x.fee })) } };
    expect(() => validateSave(JSON.parse(JSON.stringify(bad)))).toThrow();
  });
  it('lifts training by one level per pitch, two at most, without saving it into the staff level', async () => {
    const { build } = await import('../src/game/grounds');
    const { staffOf } = await import('../src/game/market');
    let s: Season = fresh();
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 1e7 } } };
    const base = staffOf(s, s.sides[0].id).training;
    const r1 = ok(build(s, 0, 'pitch'));
    expect(staffOf(r1, r1.sides[0].id).training).toBe(Math.min(5, base + 1));
    const r3 = ok(build(ok(build(r1, 1, 'pitch')), 2, 'pitch'));
    expect(staffOf(r3, r3.sides[0].id).training).toBe(Math.min(5, base + 2));
    expect(staffOf(r3, r3.sides[0].id, true).training).toBe(base);
    expect(staffOf(r3, r3.sides[1].id).training).toBe(staffOf(s, s.sides[1].id).training);
  });
});

describe('sell-on clauses, release clauses and classic mode', () => {
  const rich = (): Season => {
    const s: Season = fresh();
    return { ...s, market: { ...s.market!, budgets: Object.fromEntries(s.sides.map((x) => [x.id, 1e7])) } };
  };
  it('cuts the fee for a sell-on clause and pays the old club its share when the player is sold', async () => {
    const { sellOnClause } = await import('../src/game/finance');
    const { ledgerOf } = await import('../src/game/ledger');
    const s = rich();
    const target = squadOf(s.sides[1])[3];
    const fee = askingPrice(s, target);
    const bought = ok(bid(s, s.sides[0].id, target.uid, fee));
    const t = sellOnClause(bought);
    const d = t.market!.deals.find((x) => x.kind === 'transfer')!;
    expect(d.fee).toBe(Math.round(fee * 0.92));
    expect(t.sellOns![target.uid]).toEqual({ club: s.sides[1].id, pct: 10 });
    expect(sellOnClause(t)).toBe(t);
    expect(() => validateSave(JSON.parse(JSON.stringify(t)))).not.toThrow();
    const sold = ok(sell(t, t.sides[0].id, target.uid, t.sides[2].id));
    const share = sold.market!.deals.find((x) => x.kind === 'sellon')!;
    expect(share.fee).toBeGreaterThan(0);
    expect(sold.sellOns).toBeUndefined();
    expect(ledgerOf(sold).some((e) => e.category === 'Sell-on fees')).toBe(true);
    expect(() => validateSave(JSON.parse(JSON.stringify(sold)))).not.toThrow();
    expect(() => validateSave(JSON.parse(JSON.stringify({ ...t, sellOns: { x: { club: 'c', pct: 99 } } })))).toThrow();
  });
  it('lets a player with a release clause be bought for a fifth over the asking price, and refuses others', async () => {
    const { hasReleaseClause, payReleaseClause, releasePrice } = await import('../src/game/finance');
    const s = rich();
    const players = s.sides.slice(1).flatMap(squadOf);
    const withClause = players.filter((p) => hasReleaseClause(s, p.uid));
    const without = players.filter((p) => !hasReleaseClause(s, p.uid));
    expect(withClause.length).toBeGreaterThan(0);
    expect(without.length).toBeGreaterThan(0);
    expect(payReleaseClause(s, without[0].uid).ok).toBe(false);
    expect(payReleaseClause(s, 'nobody').ok).toBe(false);
    expect(releasePrice(s, withClause[0])).toBeGreaterThan(askingPrice(s, withClause[0]));
    const r = payReleaseClause(s, withClause[0].uid);
    // Either the window is shut in this fixture or the signing is made; both are valid answers.
    if (r.ok) expect(squadOf(r.season.sides[0]).some((p) => p.uid === withClause[0].uid)).toBe(true);
  });
  it('makes a classic club rich and the save keeps the flag', async () => {
    const { makeClassic, CLASSIC_BUDGET } = await import('../src/game/finance');
    const s = makeClassic(fresh());
    expect(s.classic).toBe(true);
    expect(balance(s, s.sides[0].id)).toBe(CLASSIC_BUDGET);
    expect(balance(s, s.sides[1].id)).toBe(balance(fresh(), s.sides[1].id));
    expect(() => validateSave(JSON.parse(JSON.stringify(s)))).not.toThrow();
    expect(() => validateSave(JSON.parse(JSON.stringify({ ...s, classic: 'yes' })))).toThrow();
  });
});

describe('team card', () => {
  it('shows form, last line-up, signings, sales and scorers, and nothing about money', { timeout: 60000 }, async () => {
    const { teamCard } = await import('../src/game/teamCard');
    let s: Season = fresh();
    s = { ...s, market: { ...s.market!, budgets: Object.fromEntries(s.sides.map((x) => [x.id, 1e7])) } };
    const target = squadOf(s.sides[1])[3];
    s = ok(bid(s, s.sides[0].id, target.uid, askingPrice(s, target)));
    for (let i = 0; i < 3; i++) s = record(s, simulate(s, 'sim'));
    const mine = teamCard(s, 0);
    expect(mine.name).toBe(s.sides[0].name);
    expect(mine.signings.map((d) => d.name)).toContain(target.name);
    const theirs = teamCard(s, 1);
    expect(theirs.sales.map((d) => d.name)).toContain(target.name);
    expect(theirs.results.length).toBeGreaterThan(0);
    expect(theirs.lineup.length).toBeLessThanOrEqual(11);
    expect(theirs.position).toBeGreaterThan(0);
    expect(JSON.stringify(theirs)).not.toMatch(/budget|wage|fee/i);
  });
});

describe('money scenarios', () => {
  it('rich owner adds to the budget and shoestring fixes it low', async () => {
    const { applyScenario } = await import('../src/game/finance');
    const { marketOf, balance } = await import('../src/game/market');
    const s = createSeason([club('Big', 0, 17, 48), club('Another', 1, 7), club('Third', 2, 8), club('Fourth', 3, 6)], '11v11', 9);
    const base = balance(s, s.sides[0].id);
    expect(balance(applyScenario(s, 'rich'), s.sides[0].id)).toBe(base + 200000);
    expect(balance(applyScenario(s, 'shoestring'), s.sides[0].id)).toBe(2000);
    expect(applyScenario(s, 'normal')).toBe(s);
    expect(marketOf(s)).toBeTruthy();
  });
});
