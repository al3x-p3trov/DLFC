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
import { assign, SCOUT_ERROR, scoutedPotential, scoutedRating } from '../src/game/scouting';
import { createSeason, rollover, record, next, type Season } from '../src/game/league';
import { MAX_STAFF_LEVEL, ovrOf, squadOf, staffOf, upgradeStaff } from '../src/game/market';
import { abilityOf } from '../src/game/playerAbility';
import { selectSide, type Member } from '../src/sim/clubs';

const club = (name: string, k: number) =>
  selectSide(
    Array.from({ length: 18 }, (_, i): Member => [
      String(100 * k + i),
      name + ' ' + i,
      'L',
      'D',
      name,
      i ? 'STC' : 'GK',
      Array(47).fill(8 + ((i * 7 + k) % 9)),
      [i ? 1 : 20, ...Array(14).fill(12)],
      ['1', '0', '', '', 'f', '', '', ''],
    ]),
    '11v11',
  );
const season = (): Season => createSeason(['A', 'B', 'C', 'D'].map(club), '11v11', 2);

describe('scouting', () => {
  it('shows your own players exactly', () => {
    const s = season();
    for (const p of squadOf(s.sides[0])) expect(scoutedRating(s, p)).toEqual({ estimate: ovrOf(p), low: ovrOf(p), high: ovrOf(p), exact: true });
  });
  it('reveals exact potential only when the rival player is fully scouted', () => {
    let s = season();
    const p = squadOf(s.sides[1])[0];
    const truth = abilityOf(p).potential;
    const fog = scoutedPotential(s, p);
    expect(fog.exact).toBe(false);
    expect(fog.low).toBeLessThanOrEqual(truth);
    expect(fog.high).toBeGreaterThanOrEqual(truth);
    const started = assign(s, p.uid);
    if (!started.ok) throw Error(started.reason);
    s = started.season;
    for (let i = 0; i < 6; i++) {
      const f = next(s);
      s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    }
    expect(scoutedPotential(s, p)).toEqual({ estimate: truth, low: truth, high: truth, exact: true });
  });
  it('gives rivals an estimate within the range for the scouting level, repeatably', () => {
    const s = season();
    const level = staffOf(s, s.sides[0].id).scout;
    const rivals = s.sides.slice(1).flatMap(squadOf);
    for (const p of rivals) {
      const r = scoutedRating(s, p);
      expect(Math.abs(r.estimate - ovrOf(p))).toBeLessThanOrEqual(SCOUT_ERROR[level]);
      expect(r.low).toBeLessThanOrEqual(ovrOf(p));
      expect(r.high).toBeGreaterThanOrEqual(ovrOf(p));
      expect(scoutedRating(s, p)).toEqual(r);
    }
    expect(new Set(rivals.map((p) => scoutedRating(s, p).estimate - ovrOf(p))).size).toBeGreaterThan(3);
  });
  it('narrows the range with each upgrade until it is exact, and re-draws each season', () => {
    let s = season();
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 1e9 } } };
    const target = squadOf(s.sides[1])[5];
    let width = scoutedRating(s, target).high - scoutedRating(s, target).low;
    while (staffOf(s, s.sides[0].id).scout < MAX_STAFF_LEVEL) {
      const r = upgradeStaff(s, s.sides[0].id, 'scout');
      if (!r.ok) throw Error(r.reason);
      s = r.season;
      const now = scoutedRating(s, target);
      expect(now.high - now.low).toBeLessThanOrEqual(width);
      width = now.high - now.low;
    }
    expect(scoutedRating(s, target).exact).toBe(true);
    expect(scoutedRating(s, target).estimate).toBe(ovrOf(target));
    // A new season re-draws the error for the same players, but never within a season.
    const base = season();
    const rivals = squadOf(base.sides[1]);
    const before = rivals.map((p) => scoutedRating(base, p).estimate - ovrOf(p));
    let y = base;
    for (let i = 0; i < 12; i++) {
      const f = next(y);
      y = record(y, { index: i, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    }
    const later = rollover(y);
    const stillThere = rivals.filter((p) => squadOf(later.sides[1]).some((q) => q.uid === p.uid));
    const after = stillThere.map(
      (p) =>
        scoutedRating(
          later,
          squadOf(later.sides[1]).find((q) => q.uid === p.uid)!,
        ).estimate - ovrOf(squadOf(later.sides[1]).find((q) => q.uid === p.uid)!),
    );
    expect(after).not.toEqual(before.slice(0, after.length));
  });
});
