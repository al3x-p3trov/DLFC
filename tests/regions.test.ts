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
import { BUILD_FIXTURES, staffOf, stadiumWork, upgradeStaff } from '../src/game/market';
import { DEFAULT_YOUTH_RATING, regionBonus, regionOf, youthRating } from '../src/game/regions';
import { initialYouth } from '../src/game/youth';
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
    const mean = (r: number) => initialYouth(1, 'c', 3, 2, r).reduce((a, y) => a + y.potential, 0) / 21;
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
    expect(stadiumWork(r.season, id)).toBe(BUILD_FIXTURES);
    expect(staffOf(r.season, id).stadium).toBe(1);
    expect(staffOf(r.season, id, true).stadium).toBe(2);
    const again = upgradeStaff(r.season, id, 'stadium');
    expect(again.ok).toBe(false);
    const half = play(r.season, 2);
    expect(stadiumWork(half, id)).toBe(BUILD_FIXTURES - 2);
    expect(staffOf(half, id).stadium).toBe(1);
    const done = play(r.season, BUILD_FIXTURES);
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
