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
import { canMove, changeClub, clubStrength, jobOffers, resign, TITLE_PULL } from '../src/game/jobs';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { bid, upgradeStaff, squadOf, askingPrice } from '../src/game/market';
import { selectSide, type Member } from '../src/sim/clubs';

const club = (name: string, k: number, skill: number) =>
  selectSide(
    Array.from({ length: 16 }, (_, i): Member => [
      String(100 * k + i),
      name + ' ' + i,
      'L',
      'D',
      name,
      i ? 'STC' : 'GK',
      Array(47).fill(skill),
      [i ? 1 : 20, ...Array(14).fill(12)],
      ['1', '0', '', '', 'f', '', '', ''],
    ]),
    '11v11',
  );
/** Four clubs of rising strength: Weak 8, Low 10, Mid 12, Top 16 (ratings 40, 50, 60, 80). */
const season = (): Season => createSeason([club('Mid', 0, 12), club('Weak', 1, 8), club('Low', 2, 10), club('Top', 3, 16)], '11v11', 3);
/** Play a whole season where the managed club scores `ours` and concedes `theirs` in each of its matches. */
function play(s: Season, ours: number, theirs: number): Season {
  for (let i = 0; i < 12; i++) {
    const f = next(s);
    s = record(s, {
      index: i,
      seed: f.seed,
      mode: 'sim',
      score: f.managed ? ([0, 4, 8].includes(f.index) ? [ours, theirs] : [theirs, ours]) : [0, 0],
      goals: [],
    });
  }
  return s;
}

describe('job offers', () => {
  it('are unavailable mid-season and only below the manager’s reach at the bottom of the table', () => {
    let s = season();
    expect(canMove(s)).toBe(true);
    const f = next(s);
    s = record(s, { index: 0, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    expect(jobOffers(s)).toEqual([]);
    expect(() => resign(s)).toThrow();
    const fresh = season();
    // With no last season the manager counts as bottom: only weaker clubs.
    expect(jobOffers(fresh).map((x) => x.name)).toEqual(['Low', 'Weak']);
  });
  it('reach stronger clubs after a title', () => {
    const champions = rollover(play(season(), 3, 0));
    expect(champions.lastFinish).toBe(0);
    expect(clubStrength(champions.sides[3])).toBeGreaterThan(clubStrength(champions.sides[0]));
    const names = jobOffers(champions).map((x) => x.name);
    expect(clubStrength(champions.sides[3]) - clubStrength(champions.sides[0])).toBeGreaterThan(TITLE_PULL);
    expect(names).not.toContain('Top');
    expect(names).toContain('Low');
    const poor = rollover(play(season(), 0, 3));
    expect(poor.lastFinish).toBe(3);
    expect(jobOffers(poor).map((x) => x.name)).not.toContain('Top');
  });
});

describe('resigning and moving', () => {
  it('leaves you unemployed with no trading or staff, then a new club moves to the front', () => {
    let s = rollover(play(season(), 3, 0));
    s = resign(s);
    expect(s.unemployed).toBe(true);
    const target = squadOf(s.sides[1])[3];
    expect(bid(s, s.sides[0].id, target.uid, askingPrice(s, target)).ok).toBe(false);
    expect(upgradeStaff(s, s.sides[0].id, 'physio').ok).toBe(false);
    const offer = jobOffers(s)[0];
    const moved = changeClub(s, offer.id);
    expect(moved.sides[0].id).toBe(offer.id);
    expect(moved.sides).toHaveLength(4);
    expect(new Set(moved.sides.map((x) => x.id)).size).toBe(4);
    expect(moved.unemployed).toBe(false);
    expect(validateSave(JSON.parse(JSON.stringify(moved))).sides[0].id).toBe(offer.id);
    expect(next(moved).managed).toBe(true);
  });
  it('refuses clubs that made no offer and moves in mid-season', () => {
    const s = season();
    expect(() => changeClub(s, s.sides[3].id)).toThrow();
    const f = next(s);
    const mid = record(s, { index: 0, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    expect(() => changeClub(mid, s.sides[1].id)).toThrow();
  });
  it('rejects tampered job fields in a save', () => {
    const s = season();
    expect(() => validateSave({ ...s, unemployed: 'yes' as never })).toThrow();
    expect(() => validateSave({ ...s, lastFinish: 7 })).toThrow();
  });
});
