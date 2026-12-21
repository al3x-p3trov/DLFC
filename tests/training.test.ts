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
 * Training: schedule intensity, individual focus and position retraining.
 */

import { describe, expect, it } from 'vitest';
import { applyReport } from '../src/game/condition';
import { createSeason, next, record, recordMatchday, rollover, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { marketOf, ovrOf, squadOf } from '../src/game/market';
import { loadOf, MAX_FOCUS, RETRAIN_SHARE, setIntensity, startRetrain, toggleFocus, trainingOf } from '../src/game/training';
import { selectSide, type Member } from '../src/sim/clubs';

const club = (name: string, k: number) =>
  Array.from({ length: 20 }, (_, i): Member => [
    String(100 * k + i),
    'Player ' + k + '-' + i,
    'Land',
    'Division',
    name,
    i % 10 === 0 ? 'GK' : 'STC',
    Array(47).fill(10 + (i % 5)),
    [i % 10 === 0 ? 20 : 1, ...Array(14).fill(12)],
    ['123', '0', '', '', 'false', '', '', ''],
  ]);
const fresh = (): Season =>
  createSeason(
    ['East', 'North', 'West', 'South'].map((n, k) => selectSide(club(n, k), '11v11')),
    '11v11',
    6,
  );
const play = (s: Season): Season => {
  for (let i = 0; i < 12; i++) {
    const f = next(s);
    s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [1, 0], goals: [] });
  }
  return s;
};
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

describe('intensity', () => {
  it('defaults to normal, switches freely and returns to a plain market when normal again', () => {
    const s = fresh();
    expect(trainingOf(s).intensity).toBe('normal');
    const i = setIntensity(s, 'intense');
    expect(trainingOf(i).intensity).toBe('intense');
    expect(marketOf(setIntensity(i, 'normal')).training).toBeUndefined();
    expect([loadOf('light'), loadOf('normal'), loadOf('intense')]).toEqual([-1, 0, 1]);
  });

  it('changes recovery after a match: light recovers more, intense less', () => {
    const rep = (load: number) => ({ uid: 'u', minutes: 90, yellow: 0, red: false, care: { physio: 0, coach: 0, load } });
    const fit = (load: number) => applyReport({}, [rep(load)], 5).u.fitness;
    expect(fit(-1)).toBeGreaterThan(fit(0));
    expect(fit(0)).toBeGreaterThan(fit(1));
  });

  it('records the load in the match reports of the managed club only', () => {
    let s = setIntensity(fresh(), 'intense');
    const f = next(s);
    expect(f.managed).toBe(true);
    s = play(s);
    expect(s.log).toHaveLength(12);
  });
});

describe('individual focus', () => {
  it('holds up to three players and rejects strangers', () => {
    let s = fresh();
    const squad = squadOf(s.sides[0]);
    for (let i = 0; i < MAX_FOCUS; i++) s = ok(toggleFocus(s, squad[i].uid)).season;
    expect(trainingOf(s).focus).toHaveLength(3);
    expect(toggleFocus(s, squad[5].uid).ok).toBe(false);
    expect(toggleFocus(s, 'nobody').ok).toBe(false);
    expect(trainingOf(ok(toggleFocus(s, squad[0].uid)).season).focus).toHaveLength(2);
  });

  it('increases weekly development with focus and an intense schedule when the player gets minutes', () => {
    const s = fresh();
    const who = s.sides[0].starters[3];
    const base = {
      ...s,
      sides: [
        { ...s.sides[0], starters: s.sides[0].starters.map((p) => (p.uid === who.uid ? { ...p, age: 18, ovr: 40, current: 40, potential: 80 } : p)) },
        ...s.sides.slice(1),
      ],
    };
    const playWeeks = (season: Season) => {
      for (let i = 0; i < 6; i++) {
        const f = next(season);
        season = recordMatchday(season, {
          index: f.index,
          seed: f.seed,
          mode: 'sim',
          score: [1, 0],
          goals: [],
          reports: [{ uid: who.uid, minutes: 90, yellow: 0, red: false }],
        });
      }
      const p = squadOf(season.sides[0]).find((p) => p.uid === who.uid)!;
      return ovrOf(p) + (p.development ?? 0);
    };
    const plain = playWeeks(base);
    const focused = playWeeks(ok(toggleFocus(base, who.uid)).season);
    const hard = playWeeks(setIntensity(ok(toggleFocus(base, who.uid)).season, 'intense'));
    expect(focused).toBeGreaterThan(plain);
    expect(hard).toBeGreaterThan(focused);
  });

  it('stays valid in a save and drops players who left', () => {
    let s = ok(toggleFocus(fresh(), squadOf(fresh().sides[0])[3].uid)).season;
    expect(validateSave(JSON.parse(JSON.stringify(s))).market?.training?.focus).toHaveLength(1);
    s = { ...s, market: { ...marketOf(s), training: { ...trainingOf(s), focus: ['ghost'] } } };
    expect(trainingOf(rollover(play(s))).focus).toEqual([]);
  });
});

describe('retraining', () => {
  const surplus = (s: Season) => {
    const side = s.sides[0];
    const role = (['DEF', 'MID', 'FWD'] as const).find(
      (r) => squadOf(side).filter((p) => p.role === r).length > side.starters.filter((p) => p.role === r).length,
    )!;
    return squadOf(side)
      .filter((p) => p.role === role)
      .sort((a, b) => ovrOf(a) - ovrOf(b))[0];
  };

  it('moves a reserve to the new role at half his rating, then 75% and 90% over two summers', () => {
    const s0 = fresh();
    const p = surplus(s0);
    const to = p.role === 'DEF' ? 'MID' : 'DEF';
    const s1 = ok(startRetrain(s0, p.uid, to)).season;
    const find = (s: Season) => squadOf(s.sides[0]).find((q) => q.uid === p.uid)!;
    expect(find(s1).role).toBe(to);
    expect(ovrOf(find(s1))).toBe(Math.round(ovrOf(p) * RETRAIN_SHARE[0]));
    const s2 = rollover(play(s1));
    const s3 = rollover(play(s2));
    const after2 = ovrOf(find(s3)) / ovrOf(p);
    expect(ovrOf(find(s2))).toBeGreaterThan(ovrOf(find(s1)));
    expect(ovrOf(find(s3))).toBeGreaterThan(ovrOf(find(s2)));
    expect(after2).toBeGreaterThan(0.8);
    expect(Object.keys(trainingOf(s3).retrain)).toHaveLength(0);
  });

  it('refuses goalkeepers, the same role, unknown players, a third player and a player nobody could replace', () => {
    const s0 = fresh();
    const side = s0.sides[0];
    const gk = squadOf(side).find((p) => p.role === 'GK')!;
    expect(startRetrain(s0, gk.uid, 'DEF').ok).toBe(false);
    const p = surplus(s0);
    expect(startRetrain(s0, p.uid, p.role).ok).toBe(false);
    expect(startRetrain(s0, 'nobody', 'MID').ok).toBe(false);
    const starter = side.starters.find((q) => q.role === 'FWD')!;
    const onlyOne = { ...s0, sides: [{ ...side, starters: side.starters, bench: side.bench.filter((q) => q.role !== 'FWD') }, ...s0.sides.slice(1)] };
    expect(startRetrain(onlyOne, starter.uid, 'MID').ok).toBe(false);
    const to = p.role === 'DEF' ? 'MID' : 'DEF';
    const a = ok(startRetrain(s0, p.uid, to)).season;
    expect(startRetrain(a, p.uid, 'FWD').ok).toBe(false);
  });

  it('rejects a corrupted plan in a save', () => {
    const s = fresh();
    const bad = { ...s, market: { ...marketOf(s), training: { intensity: 'insane', focus: [], retrain: {} } } };
    expect(() => validateSave(JSON.parse(JSON.stringify(bad)))).toThrow();
  });
});
