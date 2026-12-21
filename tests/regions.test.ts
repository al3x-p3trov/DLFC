/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { describe, expect, it } from 'vitest';
import { createSeason, next, record, type Season } from '../src/game/league';
import { BUILD_MATCHDAYS, staffOf, stadiumWork, upgradeStaff, valueOf, squadOf } from '../src/game/market';
import { DEFAULT_YOUTH_RATING, regionBonus, regionOf, youthRating } from '../src/game/regions';
import { initialYouth } from '../src/game/youth';
import { clubValue, fanApproval, stadiumNameOf } from '../src/game/clubInfo';
import { validateSave } from '../src/game/leagueSave';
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
      Array(47).fill(10),
      (() => {
        const r = Array(15).fill(0);
        r[i === 0 || i === 11 ? 0 : [3, 7, 12][i % 3]] = 20;
        return r;
      })(),
      ['1', '0', '', '', 'f', '', '', ''],
    ]),
    '11v11',
  );
const rich = (): Season => {
  const s = createSeason(['A', 'B', 'C', 'D'].map(club), '11v11', 5);
  return { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 1e9 } } };
};
const play = (s: Season, n: number): Season => {
  let t = s;
  for (let i = 0; i < n; i++) t = record(t, { index: i, seed: next(t).seed, mode: 'sim', score: [0, 0], goals: [] });
  return t;
};

describe('club ticker', () => {
  it('derives supporter approval from results, board confidence and ticket price', () => {
    const s = rich();
    expect(fanApproval(s)).toBe(50);
    const f = next(s);
    const win = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [3, 0], goals: [] });
    const loss = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [0, 3], goals: [] });
    expect(fanApproval(win)).toBeGreaterThan(fanApproval(s));
    expect(fanApproval(loss)).toBeLessThan(fanApproval(s));
    const dear = { ...s, sides: [{ ...s.sides[0], ticketPrice: 500 }, ...s.sides.slice(1)] };
    expect(fanApproval(dear)).toBe(0);
    expect(fanApproval({ ...s, board: { confidence: 90, reputation: 50, warnings: 0, press: {} } })).toBeGreaterThan(50);
  });

  it('includes the squad and facilities in its assets, and persists the stadium name', () => {
    const s = rich();
    expect(clubValue(s)).toBe(squadOf(s.sides[0]).reduce((sum, p) => sum + valueOf(p), 0) + 4500);
    const r = upgradeStaff(s, s.sides[0].id, 'academy');
    if (!r.ok) throw Error(r.reason);
    expect(clubValue(r.season)).toBeGreaterThan(clubValue(s));
    expect(stadiumNameOf(s.sides[0])).toBe('A Stadium');
    const named = { ...s, sides: [{ ...s.sides[0], stadiumName: 'Harbour Ground' }, ...s.sides.slice(1)] };
    expect(validateSave(JSON.parse(JSON.stringify(named))).sides[0].stadiumName).toBe('Harbour Ground');
    const bad = { ...s, sides: [{ ...s.sides[0], stadiumName: '<script>' }, ...s.sides.slice(1)] };
    expect(() => validateSave(bad)).toThrow('Invalid squad');
  });
});

describe('regional youth ratings', () => {
  it('reads the country from a club id and rates it 1 to 5', () => {
    expect(regionOf('club-["Spain","La Liga","X"]')).toBe('Spain');
    expect(regionOf('plain')).toBeUndefined();
    expect(regionOf('club-{bad')).toBeUndefined();
    expect(youthRating('club-["Spain","a","b"]')).toBe(5);
    expect(youthRating('club-["Bulgaria","a","b"]')).toBe(2);
    expect(youthRating('club-["Narnia","a","b"]')).toBe(DEFAULT_YOUTH_RATING);
    expect(youthRating('plain')).toBe(DEFAULT_YOUTH_RATING);
  });
  it('adds potential in strong regions and takes it away in weak ones', () => {
    expect(regionBonus('club-["Spain","a","b"]')).toBe(4);
    expect(regionBonus('club-["Bulgaria","a","b"]')).toBe(-2);
    expect(regionBonus('plain')).toBe(0);
    const mean = (r: number) =>
      (() => {
        const l = initialYouth(1, 'c', 3, 2, r);
        return l.reduce((a, y) => a + y.potential, 0) / l.length;
      })();
    expect(mean(4)).toBeGreaterThan(mean(0));
    expect(mean(0)).toBeGreaterThan(mean(-2));
  });
});

describe('stadium building', () => {
  it('only counts an extension once it is built, and blocks a second one meanwhile', () => {
    const s = rich();
    const id = s.sides[0].id;
    const r = upgradeStaff(s, id, 'stadium');
    if (!r.ok) throw Error(r.reason);
    expect(stadiumWork(r.season, id)).toBe(BUILD_MATCHDAYS);
    expect(staffOf(r.season, id).stadium).toBe(1);
    expect(staffOf(r.season, id, true).stadium).toBe(2);
    const again = upgradeStaff(r.season, id, 'stadium');
    expect(again.ok).toBe(false);
    const half = play(r.season, 4);
    expect(stadiumWork(half, id)).toBe(BUILD_MATCHDAYS - 2);
    expect(staffOf(half, id).stadium).toBe(1);
    const done = play(r.season, BUILD_MATCHDAYS * 2);
    expect(stadiumWork(done, id)).toBe(0);
    expect(staffOf(done, id).stadium).toBe(2);
    expect(upgradeStaff(done, id, 'stadium').ok).toBe(true);
  });
  it('does not delay other departments', () => {
    const s = rich();
    const r = upgradeStaff(s, s.sides[0].id, 'physio');
    if (!r.ok) throw Error(r.reason);
    expect(staffOf(r.season, s.sides[0].id).physio).toBe(2);
  });
});
