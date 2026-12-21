/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/**
 * Player screen numbers: card, positions, scouting fog, form, morale and today's rating.
 */

import { describe, expect, it } from 'vitest';
import { bestPositions, cardOf, fogged, moodOf } from '../src/game/profile';
import { createSeason, next, record, type Season } from '../src/game/league';
import { ovrOf, squadOf } from '../src/game/market';
import { abilityOf, generatedAge, memberAbility, withCurrentAbility } from '../src/game/playerAbility';
import { validateSave } from '../src/game/leagueSave';
import { agePlayer, progressPlayer } from '../src/game/playerProgression';
import { schedule } from '../src/game/fixtures';
import { selectSide, strength, type Member } from '../src/sim/clubs';

const member = (uid: string, attrs: number[] = Array(47).fill(12)): Member => [
  uid,
  'Name ' + uid,
  'Land',
  'Div',
  'Club',
  'STC',
  attrs,
  [1, 1, 1, 1, 1, 1, 9, 14, 9, 12, 16, 12, 18, 1, 1],
  ['1', '0', '', '', 'false', '', '', ''],
];

const club = (name: string, k: number) =>
  Array.from({ length: 16 }, (_, i): Member => [
    String(100 * k + i),
    'Player ' + k + '-' + i,
    'Land',
    'Division',
    name,
    i % 8 === 0 ? 'GK' : 'STC',
    Array(47).fill(12),
    [i % 8 === 0 ? 20 : 1, ...Array(14).fill(12)],
    ['123', '0', '', '', 'false', '', '', ''],
  ]);
const fresh = (): Season =>
  createSeason(
    ['East', 'North', 'West', 'South'].map((n, k) => selectSide(club(n, k), '11v11')),
    '11v11',
    4,
  );

describe('career player ability', () => {
  it('develops young players with minutes, stays flat through thirty and declines faster without minutes later', () => {
    const base = fresh().sides[0].starters[0];
    const rate = (age: number, minutes: number, quality = 1) => {
      let p = { ...base, age, current: 60, ovr: 60, potential: 85 };
      for (let i = 0; i < 38; i++) p = progressPlayer(p, minutes, quality) as typeof p;
      return p.current;
    };
    expect(rate(18, 90)).toBeGreaterThan(rate(24, 90));
    expect(rate(18, 0)).toBe(60);
    expect(rate(29, 90)).toBe(60);
    expect(rate(32, 90)).toBeLessThan(60);
    expect(rate(35, 90)).toBeLessThan(rate(32, 90));
    expect(rate(35, 0)).toBeLessThan(rate(35, 90));
    expect(rate(18, 90, 1.5)).toBeGreaterThan(rate(18, 90));
    let veteran = { ...base, age: 35, current: 60, potential: 60, ovr: 60 };
    for (let i = 0; i < 38; i++) veteran = progressPlayer(veteran, 90) as typeof veteran;
    expect(veteran.current).toBeLessThan(60);
    expect(agePlayer({ ...base, age: 20 })?.age).toBe(21);
    expect(agePlayer({ ...base, age: 43 })).toBeUndefined();
  });

  it('generates stable realistic ages and ratings with headroom for young players', () => {
    const ages = Array.from({ length: 1000 }, (_, i) => generatedAge(String(i)));
    expect(Math.min(...ages)).toBe(16);
    expect(Math.max(...ages)).toBe(38);
    expect(ages.filter((age) => age >= 20 && age <= 29).length).toBeGreaterThan(500);
    const m = member('10');
    expect(memberAbility(m)).toEqual(memberAbility(m));
    const s = fresh();
    for (const side of s.sides)
      for (const p of squadOf(side)) {
        expect(p.age).toBe(generatedAge(p.uid));
        expect(p.current).toBe(p.ovr);
        expect(p.potential).toBeGreaterThanOrEqual(p.current!);
        expect(p.potential).toBeLessThanOrEqual(99);
      }
    const p = s.sides[0].starters[0];
    const changed = withCurrentAbility(p, 75);
    expect(ovrOf(changed)).toBe(75);
    expect(changed.ovr).toBe(75);
    expect(abilityOf(changed).potential).toBeGreaterThanOrEqual(75);
    const old = JSON.parse(JSON.stringify(s));
    delete old.sides[0].starters[0].age;
    delete old.sides[0].starters[0].current;
    delete old.sides[0].starters[0].potential;
    expect(abilityOf(validateSave(old).sides[0].starters[0])).toEqual(abilityOf(p));
    const bad = JSON.parse(JSON.stringify(s));
    bad.sides[0].starters[0].potential = 1;
    expect(() => validateSave(bad)).toThrow('Invalid player');
  });
});

describe('player card', () => {
  it('uses the roster ratings when present', () => {
    expect(cardOf(member('1'), [66, 67, 61, 69, 67, 51, 52])).toEqual({ overall: 66, six: [67, 61, 69, 67, 51, 52], rated: true });
  });

  it('works the numbers out from attributes otherwise, always between 1 and 99', () => {
    const c = cardOf(member('1'));
    expect(c.rated).toBe(false);
    expect(c.overall).toBe(strength(member('1')));
    expect(c.six).toHaveLength(6);
    expect(c.six.every((n) => n >= 1 && n <= 99)).toBe(true);
    expect(cardOf(member('2', Array(47).fill(20))).six[0]).toBe(99);
  });

  it('lists the three best positions first', () => {
    const labels = 'GK SW DL DC DR DM ML MC MR AML AMC AMR STC WBL WBR'.split(' ');
    expect(bestPositions(member('1'), labels).map((x) => x.label)).toEqual(['STC', 'AMC', 'MC']);
  });

  it('widens an attribute by the scouting fog and keeps it inside 1 to 20', () => {
    expect(fogged(10, 2)).toEqual({ low: 8, high: 12 });
    expect(fogged(1, 3)).toEqual({ low: 1, high: 4 });
    expect(fogged(19, 3)).toEqual({ low: 16, high: 20 });
    expect(fogged(10, 0)).toEqual({ low: 10, high: 10 });
    expect(fogged(70, 8, 99)).toEqual({ low: 62, high: 78 });
  });
});

describe("form, morale and today's rating", () => {
  it('starts neutral and equals the overall', () => {
    const s = fresh();
    const p = squadOf(s.sides[0])[2];
    expect(moodOf(s, p.uid, 70)).toEqual({ form: 60, morale: 65, today: 70 });
  });

  it('lifts morale after wins, drops it after defeats and rewards goals with form', () => {
    let s = fresh();
    const hero = squadOf(s.sides[0])[2];
    for (let i = 0; i < 3; i++) {
      const f = next(s);
      const at = (schedule[f.index] as readonly number[]).indexOf(0);
      const mine = at >= 0;
      s = record(s, {
        index: f.index,
        seed: f.seed,
        mode: 'sim',
        score: mine ? (at === 0 ? [2, 0] : [0, 2]) : [0, 0],
        goals: mine ? [{ minute: 5, team: at, name: hero.name, ownGoal: false }] : [],
      });
    }
    const m = moodOf(s, hero.uid, 70);
    expect(m.morale).toBeGreaterThan(65);
    expect(m.form).toBeGreaterThan(60);
    expect(m.today).toBeGreaterThanOrEqual(70);
  });

  it('ignores a player who is not in the season', () => {
    expect(moodOf(fresh(), 'nobody', 55)).toEqual({ form: 60, morale: 65, today: 55 });
  });
});
