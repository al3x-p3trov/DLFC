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
import { resign, changeClub, jobOffers } from '../src/game/jobs';
import { createSeason, next, record, rollover, youthOf, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { squadOf, upgradeStaff } from '../src/game/market';
import {
  advanceYouth,
  ageLabel,
  BANDS,
  GRADUATE_MIN,
  initialYouth,
  intakeSize,
  MAX_YOUTH,
  trainingBonus,
  validateYouth,
  youthOvr,
  type Youth,
} from '../src/game/youth';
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

describe('youth ladder', () => {
  it('labels the seven age groups U9 to U21', () => {
    expect(Array.from({ length: BANDS }, (_, b) => ageLabel(b))).toEqual(['U9', 'U11', 'U13', 'U15', 'U17', 'U19', 'U21']);
  });
  it('starts with a full, repeatable ladder of invented children with unique ids', () => {
    const a = initialYouth(1, 'club', 3, 2);
    expect(a).toHaveLength(BANDS * 3);
    for (let band = 0; band < BANDS; band++) expect(a.filter((y) => y.band === band)).toHaveLength(3);
    expect(new Set(a.map((y) => y.uid)).size).toBe(a.length);
    expect(initialYouth(1, 'club', 3, 2)).toEqual(a);
    expect(initialYouth(2, 'club', 3, 2)).not.toEqual(a);
  });
  it('rises in a straight line to the potential, and training raises that potential', () => {
    const y: Youth = { uid: 'x', name: 'N', role: 'MID', potential: 75, band: 0 };
    const rating = (band: number, training = 1) => youthOvr({ ...y, band }, training);
    expect(rating(0)).toBe(15);
    expect(rating(6)).toBe(75);
    for (let b = 1; b < BANDS; b++) expect(rating(b)).toBeGreaterThan(rating(b - 1));
    expect(rating(6, 5)).toBe(75 + trainingBonus(5));
    expect(trainingBonus(1)).toBe(0);
    expect(trainingBonus(5)).toBe(4);
  });
  it('moves everyone up a year, graduates the good under-21s, releases the weak and brings in new children', () => {
    const ladder: Youth[] = [
      { uid: 'a', name: 'A', role: 'DEF', potential: 80, band: 6 },
      { uid: 'b', name: 'B', role: 'MID', potential: GRADUATE_MIN - 5, band: 6 },
      { uid: 'c', name: 'C', role: 'FWD', potential: 60, band: 2 },
    ];
    const r = advanceYouth(ladder, 1, 'club', 4, 1, 1);
    expect(r.graduates.map((g) => g.uid)).toEqual(['a']);
    expect(r.graduates[0].ovr).toBe(80);
    expect(r.graduates[0].years).toBe(3);
    expect(r.released.map((y) => y.uid)).toEqual(['b']);
    expect(r.youth.find((y) => y.uid === 'c')!.band).toBe(3);
    expect(r.youth.filter((y) => y.band === 0)).toHaveLength(intakeSize(1));
    expect(advanceYouth(ladder, 1, 'club', 4, 1, 1)).toEqual(r);
    // Training lifts a borderline player over the line.
    const edge: Youth[] = [{ uid: 'e', name: 'E', role: 'MID', potential: GRADUATE_MIN - 2, band: 6 }];
    expect(advanceYouth(edge, 1, 'club', 4, 1, 1).graduates).toHaveLength(0);
    expect(advanceYouth(edge, 1, 'club', 4, 1, 5).graduates).toHaveLength(1);
  });
  it('is capped, and better academies take in more children with higher potential', () => {
    let ladder = initialYouth(3, 'club', 1, 5);
    for (let y = 2; y < 30; y++) {
      ladder = advanceYouth(ladder, 3, 'club', y, 5, 1).youth;
      expect(ladder.length).toBeLessThanOrEqual(MAX_YOUTH);
      expect(new Set(ladder.map((c) => c.uid)).size).toBe(ladder.length);
    }
    expect(intakeSize(1)).toBe(2);
    expect(intakeSize(3)).toBe(3);
    expect(intakeSize(5)).toBe(4);
    const mean = (l: Youth[]) => l.reduce((a, c) => a + c.potential, 0) / l.length;
    expect(mean(initialYouth(3, 'club', 1, 5))).toBeGreaterThan(mean(initialYouth(3, 'club', 1, 1)));
  });
  it('is checked when loading: shape, range, duplicates and clashes with squad players', () => {
    const ok: Youth[] = [{ uid: 'u1', name: 'N', role: 'DEF', potential: 50, band: 2 }];
    expect(validateYouth(ok, new Set())).toEqual(ok);
    expect(validateYouth(undefined, new Set())).toBeUndefined();
    for (const bad of [
      'x',
      [{ ...ok[0], uid: '' }],
      [{ ...ok[0], role: 'XX' }],
      [{ ...ok[0], potential: 0 }],
      [{ ...ok[0], potential: 99.5 }],
      [{ ...ok[0], band: 7 }],
      [{ ...ok[0], band: -1 }],
      [ok[0], ok[0]],
      Array.from({ length: MAX_YOUTH + 9 }, (_, i) => ({ ...ok[0], uid: 'k' + i })),
    ])
      expect(() => validateYouth(bad, new Set())).toThrow();
    expect(() => validateYouth(ok, new Set(['u1']))).toThrow();
  });
  it('feeds the first team at rollover, keeps the squad legal and saves cleanly for many seasons', () => {
    let s = fresh();
    expect(youthOf(s)).toHaveLength(BANDS * 3);
    const known = new Set<string>();
    for (let y = 1; y <= 12; y++) {
      s = rollover(play(s));
      expect(s.youth).toBeDefined();
      expect(validateSave(JSON.parse(JSON.stringify(s))).year).toBe(y + 1);
      for (const p of squadOf(s.sides[0])) known.add(p.uid);
      expect(squadOf(s.sides[0]).length).toBeLessThanOrEqual(28);
      expect(squadOf(s.sides[0]).length).toBeGreaterThanOrEqual(14);
    }
    // Some graduates reached the first team over twelve summers.
    expect([...known].some((u) => u.startsWith('uy'))).toBe(true);
  });
  it('is rejected by the save check when a child shares an id with a squad player', () => {
    let s = rollover(play(fresh()));
    const clash = { ...s, youth: [{ ...s.youth![0], uid: s.sides[0].starters[0].uid }] };
    expect(() => validateSave(JSON.parse(JSON.stringify(clash)))).toThrow();
    s = { ...s };
  });
  it('is left alone while unemployed and replaced when a new club is taken', () => {
    let s = rollover(play(fresh()));
    const before = s.youth;
    const out = resign(s);
    const gone = rollover(play({ ...out, unemployed: true } as Season));
    expect(gone.youth).toEqual(before);
    const offers = jobOffers(resign(s));
    if (offers.length) {
      const moved = changeClub(resign(s), offers[0].id);
      expect(moved.youth).toBeUndefined();
      expect(youthOf(moved)).toHaveLength(BANDS * 3);
    }
  });
  it('lets the training department be upgraded like the others', () => {
    const s = fresh();
    const rich = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 1e9 } } };
    const r = upgradeStaff(rich, s.sides[0].id, 'training');
    expect(r.ok).toBe(true);
  });
});
