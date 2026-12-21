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
  ageContracts,
  aiSignFree,
  freeAgents,
  MAX_YEARS,
  searchFreeAgents,
  renew,
  renewalCost,
  RENEWAL_YEARS,
  releasePlayer,
  signFree,
  signingBonus,
  yearsLeft,
} from '../src/game/contracts';
import { inbox } from '../src/game/inbox';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { balance, MAX_SQUAD_SIZE, MIN_SQUAD, squadOf, wageOf } from '../src/game/market';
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

describe('free agents', () => {
  const expiring = (s: Season): Season => ({
    ...s,
    sides: s.sides.map((x, i) =>
      i === 0 ? { ...x, starters: x.starters.map((p) => ({ ...p, years: 1 })), bench: x.bench.map((p) => ({ ...p, years: 1 })) } : x,
    ),
  });
  it('collect the players the managed club lets go and can be signed until the next summer', () => {
    const before = fresh();
    const summer = rollover(play(expiring(before)));
    const pool = freeAgents(summer);
    expect(pool.length).toBeGreaterThan(0);
    const inClub = new Set(summer.sides.flatMap(squadOf).map((p) => p.uid));
    for (const p of pool) expect(inClub.has(p.uid)).toBe(false);
    expect(validateSave(JSON.parse(JSON.stringify(summer))).year).toBe(2);
    const target = pool[0];
    const signed = signFree(summer, target.uid);
    if (!signed.ok) throw Error(signed.reason);
    expect(squadOf(signed.season.sides[0]).find((p) => p.uid === target.uid)?.years).toBe(3);
    expect(freeAgents(signed.season).some((p) => p.uid === target.uid)).toBe(false);
    expect(balance(signed.season, summer.sides[0].id)).toBe(balance(summer, summer.sides[0].id) - signingBonus(target));
    expect(inbox(signed.season).some((m) => m.text.startsWith('Signed free agent ' + target.name))).toBe(true);
    expect(validateSave(JSON.parse(JSON.stringify(signed.season))).year).toBe(2);
    expect(signFree(signed.season, target.uid).ok).toBe(false);
    // Next summer the pool is replaced by that summer's departures.
    const later = rollover(play(signed.season));
    expect(freeAgents(later).some((p) => p.uid === pool[1]?.uid)).toBe(false);
  });
  it('refuses when unemployed, broke or the incoming player is too weak to register', () => {
    const summer = rollover(play(expiring(fresh())));
    const uid = freeAgents(summer)[0].uid;
    expect(signFree({ ...summer, unemployed: true }, uid).ok).toBe(false);
    expect(signFree({ ...summer, market: { ...summer.market!, budgets: { ...summer.market!.budgets, [summer.sides[0].id]: -1e9 } } }, uid).ok).toBe(false);
    const side = summer.sides[0];
    const strong = squadOf(side).map((p) => ({ ...p, current: 99, ovr: 99, potential: 99 }));
    const full = {
      ...summer,
      sides: [
        {
          ...side,
          starters: strong.slice(0, side.starters.length),
          bench: [
            ...strong.slice(side.starters.length),
            ...Array.from({ length: MAX_SQUAD_SIZE - strong.length }, (_, i) => ({ ...strong[i % strong.length], uid: 'extra' + i })),
          ],
        },
        ...summer.sides.slice(1),
      ],
    };
    expect(signFree(full, uid).ok).toBe(false);
    expect(signFree(summer, 'nobody').ok).toBe(false);
  });
  it('searches and registers released players from any club, and asks you to release someone at forty', () => {
    const s = fresh();
    const home = s.sides[0];
    const bench = Array.from({ length: MAX_SQUAD_SIZE - home.starters.length }, (_, i) => ({
      ...home.bench[i % home.bench.length],
      uid: 'reserve-' + i,
      current: 30,
      ovr: 30,
    }));
    const star = { ...home.bench[0], uid: 'free-star', name: 'Searched Star', current: 99, potential: 99, ovr: 99, years: 0 };
    const pool = { ...s, sides: [{ ...home, bench }, ...s.sides.slice(1)], market: { ...s.market!, pool: [star] } };
    expect(searchFreeAgents(pool, 'searched', star.role)).toEqual([star]);
    expect(searchFreeAgents(pool, 'unknown')).toEqual([]);
    const refused = signFree(pool, star.uid);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toMatch(/squad is full/);
    const room = releasePlayer(pool, 'reserve-0');
    if (!room.ok) throw Error(room.reason);
    const r = signFree(room.season, star.uid);
    if (!r.ok) throw Error(r.reason);
    expect(squadOf(r.season.sides[0])).toHaveLength(MAX_SQUAD_SIZE);
    expect(squadOf(r.season.sides[0]).some((p) => p.uid === star.uid)).toBe(true);
    expect(freeAgents(r.season)).toHaveLength(1);
    expect(freeAgents(r.season)[0].ovr).toBe(30);
    expect(() => validateSave(JSON.parse(JSON.stringify(r.season)))).not.toThrow();
  });

  it('are rejected by the save check when they clash with a squad player', () => {
    const summer = rollover(play(expiring(fresh())));
    const clash = { ...summer, market: { ...summer.market!, pool: [{ ...freeAgents(summer)[0], uid: summer.sides[0].starters[0].uid }] } };
    expect(() => validateSave(JSON.parse(JSON.stringify(clash)))).toThrow();
  });
});

describe('contract wages and computer free agents', () => {
  const player = (years: number) => ({ uid: 'w', name: 'W', role: 'MID' as const, speed: 1, drain: 1, ovr: 70, years });
  it('pays more for a longer contract', () => {
    expect(wageOf(player(5))).toBeGreaterThan(wageOf(player(1)));
    for (let y = 2; y <= 5; y++) expect(wageOf(player(y))).toBeGreaterThanOrEqual(wageOf(player(y - 1)));
  });
  it('lets computer clubs sign the best unsigned free agents they need, once each, and pay for them', () => {
    const s = createSeason(['A', 'B', 'C', 'D'].map(club), '11v11', 5);
    const star = { uid: 'f1', name: 'Star', role: 'MID' as const, speed: 1, drain: 1, ovr: 99 };
    const budget = 10 * signingBonus(star);
    const budgets = Object.fromEntries(s.sides.map((x) => [x.id, budget]));
    const dud = { uid: 'f2', name: 'Dud', role: 'MID' as const, speed: 1, drain: 1, ovr: 5 };
    const r = aiSignFree(s.sides, [star, dud], budgets, 0);
    expect(r.signed.length).toBeGreaterThan(0);
    expect(r.signed.every((x) => x.player.uid === 'f1')).toBe(true);
    expect(r.signed).toHaveLength(1);
    expect(r.signed[0].club).not.toBe(s.sides[0].id);
    expect(r.budgets[r.signed[0].club]).toBe(budget - signingBonus(star));
    expect(r.budgets[s.sides[0].id]).toBe(budget);
    expect(squadOf(r.sides[0])).toEqual(squadOf(s.sides[0]));
    expect(squadOf(r.sides.find((x) => x.id === r.signed[0].club)!).find((p) => p.uid === 'f1')!.years).toBe(3);
  });
  it('skips clubs that are full or too poor', () => {
    const s = createSeason(['A', 'B', 'C', 'D'].map(club), '11v11', 5);
    const star = { uid: 'f1', name: 'Star', role: 'MID' as const, speed: 1, drain: 1, ovr: 99 };
    const poor = Object.fromEntries(s.sides.map((x) => [x.id, 1]));
    expect(aiSignFree(s.sides, [star], poor, 0).signed).toHaveLength(0);
  });
  it('runs through a rollover with the old pool and keeps the save valid', () => {
    let s = createSeason(['A', 'B', 'C', 'D'].map(club), '11v11', 5);
    for (let y = 0; y < 4; y++) {
      for (let i = 0; i < 12; i++) s = record(s, { index: i, seed: next(s).seed, mode: 'sim', score: [0, 0], goals: [] });
      s = rollover(s);
      expect(validateSave(JSON.parse(JSON.stringify(s))).year).toBe(s.year);
    }
  });
});
