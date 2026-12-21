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
  academyTeams,
  activeBands,
  advanceYouth,
  ageLabel,
  BANDS,
  FIRST_AGE,
  GRADUATE_AGE,
  GRADUATE_MIN,
  initialYouth,
  intakeSize,
  MAX_YOUTH,
  MIN_PROMOTE_AGE,
  naturalBand,
  promoteFirstTeam,
  promoteYouth,
  trainingBonus,
  validateYouth,
  youthOvr,
  type Youth,
} from '../src/game/youth';
import { intakeReport, loanYouth, promoteFirst, promoteTeam, setMentor, youthLeague } from '../src/game/academyActions';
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

const child = (over: Partial<Youth> = {}): Youth => ({ uid: 'x', name: 'N', role: 'MID', potential: 75, band: 0, age: 7, ...over });

describe('academy teams', () => {
  const sides = fresh().sides;
  it('labels the seven age groups U9 to U21 and places players by age', () => {
    expect(Array.from({ length: BANDS }, (_, b) => ageLabel(b))).toEqual(['U9', 'U11', 'U13', 'U15', 'U17', 'U19', 'U21']);
    expect([7, 8, 9, 10, 15, 16, 20].map(naturalBand)).toEqual([0, 0, 1, 1, 4, 4, 6]);
    expect(activeBands(0)).toEqual([]);
    expect(activeBands(2)).toEqual([5, 6]);
    expect(activeBands(7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it('gives the biggest clubs more teams, lets the academy level open more, and leaves small clubs with none', () => {
    const strong = { ...sides[0], leagueTier: 1, starters: sides[0].starters.map((p) => ({ ...p, ovr: 90 })) };
    const weak = (tier: number) => ({ ...sides[1], leagueTier: tier, starters: sides[1].starters.map((p) => ({ ...p, ovr: 30 })) });
    const mid = { ...weak(1), id: 'w2', starters: sides[1].starters.map((p) => ({ ...p, ovr: 60 })) };
    const league = [
      strong,
      { ...strong, id: 's2' },
      mid,
      { ...weak(1), id: 'w1' },
      { ...weak(1), id: 'w2b' },
      { ...weak(1), id: 'w3', starters: sides[1].starters.map((p) => ({ ...p, ovr: 10 })) },
    ];
    expect(academyTeams(strong, league, 1)).toBe(5);
    expect(academyTeams(mid, league, 1)).toBe(3);
    expect(academyTeams(league[5], league, 1)).toBe(2);
    expect(academyTeams(strong, league, 3)).toBe(7);
    expect(academyTeams(weak(4), [weak(4)], 1)).toBe(0);
    expect(academyTeams(weak(4), [weak(4)], 2)).toBe(1);
    expect(academyTeams(weak(3), [weak(3), { ...weak(3), id: 'z' }, { ...weak(3), id: 'y' }], 1)).toBeLessThanOrEqual(1);
    expect(academyTeams(strong, league, 5)).toBe(BANDS);
  });
  it('starts a repeatable academy with two birth years in each team and unique ids', () => {
    const a = initialYouth(1, 'club', 3, 2, 0, 5);
    expect(a).toHaveLength(5 * 2 * intakeSize(2));
    expect([...new Set(a.map((y) => y.band))].sort()).toEqual([2, 3, 4, 5, 6]);
    for (const y of a) {
      expect(naturalBand(y.age)).toBe(y.band);
      expect(y.age).toBeGreaterThanOrEqual(FIRST_AGE);
      expect(y.age).toBeLessThan(GRADUATE_AGE);
    }
    expect(new Set(a.map((y) => y.uid)).size).toBe(a.length);
    expect(initialYouth(1, 'club', 3, 2, 0, 5)).toEqual(a);
    expect(initialYouth(2, 'club', 3, 2, 0, 5)).not.toEqual(a);
    expect(initialYouth(1, 'club', 3, 2, 0, 0)).toEqual([]);
  });
  it('holds many players at a big club: dozens, not two or three', () => {
    expect(initialYouth(1, 'club', 3, 3, 0, BANDS).length).toBeGreaterThanOrEqual(80);
    expect(initialYouth(1, 'club', 3, 1, 0, 2).length).toBeGreaterThanOrEqual(20);
  });
});

describe('ratings and the yearly step', () => {
  it('rises in a straight line with age to the potential, and training raises that potential', () => {
    const rating = (age: number, training = 1) => youthOvr(child({ age }), training);
    expect(rating(FIRST_AGE)).toBe(15);
    expect(rating(GRADUATE_AGE)).toBe(75);
    for (let a = FIRST_AGE + 1; a <= GRADUATE_AGE; a++) expect(rating(a)).toBeGreaterThan(rating(a - 1));
    expect(rating(GRADUATE_AGE, 5)).toBe(75 + trainingBonus(5));
    expect(trainingBonus(1)).toBe(0);
    expect(trainingBonus(5)).toBe(4);
  });
  it('ages everyone, moves them up when they outgrow a team, graduates the good, releases the weak and brings in children', () => {
    const ladder: Youth[] = [
      child({ uid: 'a', role: 'DEF', potential: 80, band: 6, age: 20 }),
      child({ uid: 'b', potential: GRADUATE_MIN - 5, band: 6, age: 20 }),
      child({ uid: 'c', role: 'FWD', potential: 60, band: 0, age: 8 }),
      child({ uid: 'd', role: 'FWD', potential: 60, band: 2, age: 11 }),
    ];
    const r = advanceYouth(ladder, 1, 'club', 4, 1, 1, 0, BANDS);
    expect(r.graduates.map((g) => g.uid)).toEqual(['a']);
    expect(r.graduates[0].age).toBe(GRADUATE_AGE);
    expect(r.graduates[0].ovr).toBe(80);
    expect(r.graduates[0].years).toBe(3);
    expect(r.released.map((y) => y.uid)).toEqual(['b']);
    expect(r.youth.find((y) => y.uid === 'c')).toMatchObject({ age: 9, band: 1 });
    expect(r.youth.find((y) => y.uid === 'd')).toMatchObject({ age: 12, band: 2 });
    expect(r.youth.find((y) => y.uid === 'c')).toMatchObject({ age: 9, band: 1 });
    expect(r.youth.filter((y) => y.band === 0 && y.age === 7)).toHaveLength(intakeSize(1));
    expect(advanceYouth(ladder, 1, 'club', 4, 1, 1, 0, BANDS)).toEqual(r);
    // Training lifts a borderline player over the line.
    const edge = [child({ uid: 'e', potential: GRADUATE_MIN - 2, band: 6, age: 20 })];
    expect(advanceYouth(edge, 1, 'club', 4, 1, 1, 0, BANDS).graduates).toHaveLength(0);
    expect(advanceYouth(edge, 1, 'club', 4, 1, 5, 0, BANDS).graduates).toHaveLength(1);
  });
  it('keeps a manually promoted player in his higher team', () => {
    const up = [child({ uid: 'p', band: 5, age: 15 })];
    expect(advanceYouth(up, 1, 'club', 4, 1, 1, 0, BANDS).youth.find((y) => y.uid === 'p')).toMatchObject({ band: 5, age: 16 });
  });
  it('brings new arrivals into the youngest team the club runs, opens teams that were added and closes an academy that shrinks to none', () => {
    const small = advanceYouth([], 1, 'club', 4, 1, 1, 0, 2);
    expect([...new Set(small.youth.map((y) => y.band))].sort()).toEqual([5, 6]);
    const grown = advanceYouth(small.youth, 1, 'club', 5, 1, 1, 0, 3);
    expect(grown.youth.filter((y) => y.band === 4).length).toBeGreaterThan(0);
    const none = advanceYouth(grown.youth, 1, 'club', 6, 1, 1, 0, 0);
    expect(none.youth).toEqual([]);
    expect(none.released.length + none.graduates.length).toBe(grown.youth.length);
  });
  it('is capped, and better academies take in more children with higher potential', () => {
    let ladder = initialYouth(3, 'club', 1, 5);
    for (let y = 2; y < 30; y++) {
      ladder = advanceYouth(ladder, 3, 'club', y, 5, 1).youth;
      expect(ladder.length).toBeLessThanOrEqual(MAX_YOUTH);
      expect(new Set(ladder.map((c) => c.uid)).size).toBe(ladder.length);
    }
    expect(intakeSize(1)).toBe(7);
    expect(intakeSize(5)).toBe(11);
    const mean = (l: Youth[]) => l.reduce((a, c) => a + c.potential, 0) / l.length;
    expect(mean(initialYouth(3, 'club', 1, 5))).toBeGreaterThan(mean(initialYouth(3, 'club', 1, 1)));
  });
});

describe('promotion', () => {
  it('moves a player up one team, but not to the U19s or U21s before 14', () => {
    const ladder = [
      child({ uid: 'k', band: 1, age: 10 }),
      child({ uid: 'u', band: 4, age: 13 }),
      child({ uid: 'v', band: 4, age: 14 }),
      child({ uid: 'w', band: 5, age: 13 }),
    ];
    const ok = promoteYouth(ladder, 'k');
    expect(ok.ok && ok.youth.find((y) => y.uid === 'k')!.band).toBe(2);
    const blocked = promoteYouth(ladder, 'u');
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.reason).toMatch(/at least 14/);
    const allowed = promoteYouth(ladder, 'v');
    expect(allowed.ok && allowed.youth.find((y) => y.uid === 'v')!.band).toBe(5);
    expect(promoteYouth(ladder, 'w').ok).toBe(false);
    expect(promoteYouth([child({ uid: 'z', band: 6, age: 19 })], 'z').ok).toBe(false);
    expect(promoteYouth(ladder, 'nobody').ok).toBe(false);
  });
  it('takes a player into the first team only from 14', () => {
    const ladder = [child({ uid: 'young', band: 3, age: 13 }), child({ uid: 'old', band: 3, age: 14, potential: 70 })];
    expect(promoteFirstTeam(ladder, 'young', 1).ok).toBe(false);
    const r = promoteFirstTeam(ladder, 'old', 1);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.youth.map((y) => y.uid)).toEqual(['young']);
      expect(r.player).toMatchObject({ uid: 'old', age: 14, years: 3 });
    }
  });
});

describe('promotion in a season', () => {
  it('moves a youth into the squad, refuses a full squad and keeps the save valid', () => {
    const s0 = fresh();
    const youth = youthOf(s0).find((y) => y.age >= MIN_PROMOTE_AGE && y.band < 6)!;
    const r = promoteFirst(s0, youth.uid);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(squadOf(r.season.sides[0]).some((p) => p.uid === youth.uid)).toBe(true);
    expect(youthOf(r.season).some((y) => y.uid === youth.uid)).toBe(false);
    expect(() => validateSave(JSON.parse(JSON.stringify(r.season)))).not.toThrow();
    const up = promoteTeam(s0, youthOf(s0).find((y) => y.band === 5)!.uid);
    expect(up.ok && youthOf(up.season).filter((y) => y.band === 6).length).toBe(youthOf(s0).filter((y) => y.band === 6).length + 1);
    const full = {
      ...s0,
      sides: s0.sides.map((side, i) =>
        i === 0 ? { ...side, bench: [...side.bench, ...Array.from({ length: 40 }, (_, k) => ({ ...side.bench[0], uid: 'fill' + k }))] } : side,
      ),
    };
    expect(promoteFirst(full, youth.uid).ok).toBe(false);
  });
});

describe('academy in a career', () => {
  it('is checked when loading: shape, range, age, duplicates and clashes with squad players', () => {
    const ok: Youth[] = [child({ uid: 'u1', role: 'DEF', potential: 50, band: 2, age: 12 })];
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
      [{ ...ok[0], age: 6 }],
      [{ ...ok[0], age: 21 }],
      [{ ...ok[0], age: undefined }],
      [ok[0], ok[0]],
      Array.from({ length: MAX_YOUTH + 9 }, (_, i) => ({ ...ok[0], uid: 'k' + i })),
    ])
      expect(() => validateYouth(bad, new Set())).toThrow();
    expect(() => validateYouth(ok, new Set(['u1']))).toThrow();
  });
  it('feeds the first team at rollover, keeps the squad legal and saves cleanly for many seasons', () => {
    let s = fresh();
    expect(youthOf(s).length).toBeGreaterThanOrEqual(20);
    const known = new Set<string>();
    for (let y = 1; y <= 12; y++) {
      s = rollover(play(s));
      expect(s.youth).toBeDefined();
      expect(validateSave(JSON.parse(JSON.stringify(s))).year).toBe(y + 1);
      for (const p of squadOf(s.sides[0])) known.add(p.uid);
      expect(squadOf(s.sides[0]).length).toBeLessThanOrEqual(40);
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
      expect(youthOf(moved).length).toBeGreaterThanOrEqual(0);
    }
  });
  it('lets the training department be upgraded like the others', () => {
    const s = fresh();
    const rich = { ...s, market: { ...s.market!, budgets: { ...s.market!.budgets, [s.sides[0].id]: 1e9 } } };
    const r = upgradeStaff(rich, s.sides[0].id, 'training');
    expect(r.ok).toBe(true);
  });
});

describe('mentors, youth loans and youth leagues', () => {
  const withKids = (): Season => {
    const s = fresh();
    return { ...s, youth: [child({ uid: 'k1', age: 17, band: 4, potential: 70 }), child({ uid: 'k2', age: 12, band: 2, potential: 70 }), ...youthOf(s)] };
  };
  const old = (s: Season) => ({
    ...s,
    sides: s.sides.map((x, i) => (i === 0 ? { ...x, bench: x.bench.map((p, j) => (j === 0 ? { ...p, age: 31 } : p)) } : x)),
  });
  it('loans out only older youngsters, a few at a time, and the loan ends in the summer with more potential', () => {
    const s = withKids();
    expect(loanYouth(s, 'k2').ok).toBe(false);
    const r = loanYouth(s, 'k1');
    if (!r.ok) throw Error(r.reason);
    expect(loanYouth(r.season, 'k1').ok).toBe(false);
    expect(loanYouth(s, 'nobody').ok).toBe(false);
    expect(() => validateSave(JSON.parse(JSON.stringify(r.season)))).not.toThrow();
    const step = advanceYouth(youthOf(r.season), 1, 'c', 2, 3, 1, 0, 7);
    const after = step.youth.find((y) => y.uid === 'k1')!;
    expect(after.potential).toBe(72);
    expect(after.loan).toBeUndefined();
  });
  it('pairs a youngster with a mentor of 27 or older, one each, and the mentor lifts his potential', () => {
    const s = old(withKids());
    const mentor = s.sides[0].bench[0];
    expect(setMentor(s, 'k1', s.sides[0].starters[0].uid).ok).toBe(false);
    const r = setMentor(s, 'k1', mentor.uid);
    if (!r.ok) throw Error(r.reason);
    expect(setMentor(r.season, 'k2', mentor.uid).ok).toBe(false);
    expect(() => validateSave(JSON.parse(JSON.stringify(r.season)))).not.toThrow();
    const step = advanceYouth(youthOf(r.season), 1, 'c', 2, 3, 1, 0, 7, new Map([[mentor.uid, 80]]));
    expect(step.youth.find((y) => y.uid === 'k1')!.potential).toBe(72);
    const gone = advanceYouth(youthOf(r.season), 1, 'c', 2, 3, 1, 0, 7, new Map());
    expect(gone.youth.find((y) => y.uid === 'k1')!.mentor).toBeUndefined();
    const cleared = setMentor(r.season, 'k1', undefined);
    if (!cleared.ok) throw Error(cleared.reason);
    expect(youthOf(cleared.season).find((y) => y.uid === 'k1')!.mentor).toBeUndefined();
  });
  it('shows a youth-league table with the club in it and an intake report', () => {
    const s = withKids();
    const t = youthLeague(s, 4);
    expect(t).toHaveLength(8);
    expect(t.filter((r) => r.mine)).toHaveLength(1);
    expect(intakeReport(s).size).toBeGreaterThan(0);
    expect(youthLeague(play(s), 4).some((r) => r.pts > 0)).toBe(true);
  });
});
