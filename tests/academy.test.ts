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
import { intakeSize } from '../src/game/youth';
import { progressPlayer, trainingQuality } from '../src/game/playerProgression';
import { intake, INTAKE_SIZE, MAX_SQUAD, prospect } from '../src/game/academy';
import { askingPrice, balance, bid, fixtureNet, squadOf, staffOf, upgradeStaff } from '../src/game/market';
import { changeClub, jobOffers, resign } from '../src/game/jobs';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { selectSide, type Member } from '../src/sim/clubs';

const club = (name: string, k: number, size = 18) =>
  selectSide(
    Array.from({ length: size }, (_, i): Member => {
      const pos = i === 0 || i === 11 ? 'GK' : ['DC', 'MC', 'STC'][i % 3];
      const ratings = Array(15).fill(0);
      ratings[['GK', 'SW', 'DL', 'DC', 'DR', 'DM', 'ML', 'MC', 'MR', 'AML', 'AMC', 'AMR', 'STC', 'WBL', 'WBR'].indexOf(pos)] = 20;
      return [String(100 * k + i), name + ' ' + i, 'L', 'D', name, pos, Array(47).fill(12), ratings, ['1', '0', '', '', 'f', '', '', '']];
    }),
    '11v11',
  );
const season = (): Season =>
  createSeason(
    ['A', 'B', 'C', 'D'].map((n, k) => club(n, k)),
    '11v11',
    4,
  );

describe('prospects', () => {
  it('are repeatable, fictional-looking and better from a better academy', () => {
    expect(prospect(1, 'club-a', 2, 0, 3)).toEqual(prospect(1, 'club-a', 2, 0, 3));
    const low = Array.from({ length: 200 }, (_, i) => prospect(i, 'c', 2, 0, 1).ovr!);
    const high = Array.from({ length: 200 }, (_, i) => prospect(i, 'c', 2, 0, 5).ovr!);
    expect(Math.min(...high)).toBeGreaterThan(Math.max(...low));
    expect(prospect(1, 'c', 2, 0, 3).uid).toMatch(/^y2-\d+-0$/);
  });
  it('join the squad, with unique ids, and old squads are released down to the maximum', () => {
    const side = club('Big', 9, 40);
    const { side: after, released } = intake(side, 7, 2, 2);
    expect(released).toHaveLength(INTAKE_SIZE);
    expect(squadOf(after)).toHaveLength(MAX_SQUAD);
    expect(new Set(squadOf(after).map((p) => p.uid)).size).toBe(MAX_SQUAD);
    expect(squadOf(after).filter((p) => p.uid.startsWith('y2-')).length).toBeLessThanOrEqual(INTAKE_SIZE);
    const small = intake(club('Small', 8, 16), 7, 2, 2).side;
    expect(squadOf(small)).toHaveLength(16 + INTAKE_SIZE);
    expect(after.starters.map((p) => p.role)).toEqual(side.starters.map((p) => p.role));
  });
});

describe('growth', () => {
  it('develops a young academy player each week without exceeding his potential', () => {
    const side = intake(club('A', 1), 1, 2, 3).side;
    const youth = squadOf(side).find((p) => p.uid.startsWith('y2-'))!;
    const start = youth.ovr!;
    let grown = youth;
    for (let i = 0; i < 160; i++) grown = progressPlayer(grown, 90);
    expect(grown.ovr).toBeGreaterThan(start);
    expect(grown.current).toBe(youth.potential);
    expect(grown.ovr).toBe(grown.current);
  });
});

describe('rollover and facilities', () => {
  it('runs a summer: prospects arrive for every club, saves stay valid and the academy level matters', () => {
    let s = season();
    const id = s.sides[0].id;
    s = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [id]: 1e9 } } };
    for (let i = 0; i < 3; i++) {
      const r = upgradeStaff(s, id, 'academy');
      if (!r.ok) throw Error(r.reason);
      s = r.season;
    }
    for (let i = 0; i < 12; i++) {
      const f = next(s);
      s = record(s, { index: i, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    }
    const after = rollover(s);
    // Computer clubs get their prospects straight away; the managed club's come up the youth ladder instead.
    for (const side of after.sides.slice(1)) expect(squadOf(side).filter((p) => p.uid.startsWith('y2-')).length).toBeGreaterThanOrEqual(1);
    expect(squadOf(after.sides[0]).filter((p) => p.uid.startsWith('y2-'))).toHaveLength(0);
    expect(after.youth!.filter((y) => y.band === 0 && y.age === 7)).toHaveLength(intakeSize(4));
    expect(staffOf(after, id).academy).toBe(4);
    expect(validateSave(JSON.parse(JSON.stringify(after))).sides).toEqual(after.sides);
  });
  it('lets a bigger stadium earn more per fixture and costs wages', () => {
    const s = season();
    const side = s.sides[0];
    const base = staffOf(s, side.id);
    expect(fixtureNet(side, { ...base, stadium: 3 }, 1, 1)).toBeGreaterThan(fixtureNet(side, base, 1, 1));
    const r = upgradeStaff(s, side.id, 'stadium');
    if (!r.ok) throw Error(r.reason);
    expect(balance(r.season, side.id)).toBeLessThan(balance(s, side.id));
  });
});

describe('long careers', () => {
  it('stay legal for forty seasons of play, signings, upgrades, job moves and rollovers', () => {
    let s = season();
    const seen = new Set<string>();
    for (let year = 1; year <= 40; year++) {
      // Spend some money every year: an academy upgrade when affordable and a signing from the strongest rival.
      const up = upgradeStaff(s, s.sides[0].id, year % 2 ? 'academy' : 'stadium');
      if (up.ok) s = up.season;
      const rival = [...squadOf(s.sides[1])].sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0))[3];
      const signing = bid(s, s.sides[0].id, rival.uid, askingPrice(s, rival));
      if (signing.ok) s = signing.season;
      for (let i = 0; i < 12; i++) {
        const f = next(s);
        s = record(s, { index: i, seed: f.seed, mode: 'holiday', score: [i % 3, (i + year) % 2], goals: [] });
      }
      s = rollover(s);
      if (year % 10 === 0) {
        // The weakest club has nobody to move down to, so offers may legitimately be empty.
        const offers = jobOffers(resign(s));
        s = offers.length ? changeClub(resign(s), offers[0].id) : s;
      }
      const all = s.sides.flatMap(squadOf);
      expect(new Set(all.map((p) => p.uid)).size).toBe(all.length);
      for (const side of s.sides) {
        expect(squadOf(side).length).toBeGreaterThanOrEqual(14);
        expect(squadOf(side).length).toBeLessThanOrEqual(MAX_SQUAD + 4);
        expect(side.starters.map((p) => p.role)).toEqual(season().sides[0].starters.map((p) => p.role));
      }
      expect(Number.isFinite(balance(s, s.sides[0].id))).toBe(true);
      all.forEach((p) => seen.add(p.uid));
      expect(validateSave(JSON.parse(JSON.stringify(s))).year).toBe(year + 1);
    }
    expect(seen.size).toBeGreaterThan(72);
  });
});

describe('assistant manager', () => {
  it('increases weekly development from level 3 and level 5', () => {
    const base = season().sides[0].starters[3];
    const player = { ...base, age: 18, current: 40, ovr: 40, potential: 80 };
    const at = (level: number) => {
      let trained: typeof base = player;
      for (let i = 0; i < 30; i++) trained = progressPlayer(trained, 90, trainingQuality(1, level));
      return trained.current! + (trained.development ?? 0);
    };
    expect(at(1)).toBe(at(2));
    expect(at(3)).toBeGreaterThan(at(1));
    expect(at(5)).toBeGreaterThan(at(3));
  });
});
