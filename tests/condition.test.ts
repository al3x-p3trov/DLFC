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
  applyReport,
  availableSide,
  conditionOf,
  fitnessAfter,
  fitnessEffect,
  injuryChance,
  isAvailable,
  missingCover,
  YELLOWS_FOR_BAN,
  type ConditionBook,
  type PlayerReport,
} from '../src/game/condition';
import { createSeason, conditionAt, next, record, rollover, schedule } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { selectSide, type Member } from '../src/sim/clubs';

/** A club of `size` players: one keeper, then outfield players, all with equal ratings. */
function club(name: string, k: number, size = 16) {
  return selectSide(
    Array.from({ length: size }, (_, i): Member => [
      String(100 * k + i),
      'Player ' + i,
      'Land',
      'Division',
      name,
      i ? 'STC' : 'GK',
      Array(47).fill(12),
      [i ? 1 : 20, ...Array(14).fill(12)],
      ['123', '0', '', '', 'false', '', '', ''],
    ]),
    '11v11',
  );
}
const sides = ['East', 'North', 'West', 'South'].map((n, k) => club(n, k));
const report = (uid: string, minutes = 90, yellow = 0, red = false): PlayerReport => ({ uid, minutes, yellow, red });

describe('fitness', () => {
  it('tires a full match more than a short appearance and rests unused players', () => {
    expect(fitnessAfter(100, 90)).toBeLessThan(fitnessAfter(100, 30));
    expect(fitnessAfter(60, 0)).toBeGreaterThan(60);
    expect(fitnessAfter(0, 90)).toBeGreaterThanOrEqual(0);
    expect(fitnessAfter(100, 0)).toBe(100);
  });
  it('slows and tires a spent player but stays inside the engine bounds', () => {
    expect(fitnessEffect(100)).toEqual({ speed: 1, drain: 1 });
    const spent = fitnessEffect(0);
    expect(spent.speed).toBeLessThan(1);
    expect(spent.drain).toBeGreaterThan(1);
    expect(spent.speed).toBeGreaterThanOrEqual(0.8);
    expect(spent.drain).toBeLessThanOrEqual(1.2 + 0.05);
  });
});

describe('injuries', () => {
  it('are more likely for tired players on the pitch for longer', () => {
    expect(injuryChance(90, 20)).toBeGreaterThan(injuryChance(90, 100));
    expect(injuryChance(90, 100)).toBeGreaterThan(injuryChance(20, 100));
    expect(injuryChance(0, 0)).toBe(0);
  });
  it('are repeatable for the same fixture and player, and appear at a sensible rate', () => {
    const reports = Array.from({ length: 2000 }, (_, i) => report('p' + i));
    const a = applyReport({}, reports, 5),
      b = applyReport({}, reports, 5);
    expect(a).toEqual(b);
    const hurt = Object.values(a).filter((c) => c.injured > 0).length;
    expect(hurt).toBeGreaterThan(40);
    expect(hurt).toBeLessThan(140);
  });
  it('count down by one for every match the club plays', () => {
    const book: ConditionBook = { a: { fitness: 90, injured: 3, banned: 0, yellows: 0 } };
    const after = applyReport(book, [report('a', 0)], 1);
    expect(after.a.injured).toBe(2);
    expect(book.a.injured).toBe(3);
  });
});

describe('suspensions', () => {
  it('ban a sent-off player for the next match only', () => {
    const sent = applyReport({}, [report('a', 90, 0, true)], 1);
    expect(sent.a.banned).toBe(1);
    expect(isAvailable(sent.a)).toBe(false);
    const served = applyReport(sent, [report('a', 0)], 2);
    expect(isAvailable(served.a)).toBe(true);
  });
  it('ban after the fifth yellow card and then start counting again', () => {
    let book: ConditionBook = {};
    for (let i = 0; i < YELLOWS_FOR_BAN - 1; i++) book = applyReport(book, [report('a', 90, 1)], 100 + i);
    expect(isAvailable(conditionOf(book, 'a'))).toBe(true);
    book = applyReport(book, [report('a', 90, 1)], 999);
    expect(conditionOf(book, 'a').banned).toBe(1);
    expect(conditionOf(book, 'a').yellows).toBe(0);
  });
  it('treat a second yellow that becomes a red as one ban, not an extra card', () => {
    const book = applyReport({}, [report('a', 90, 2, true)], 1);
    expect(book.a.yellows).toBe(0);
    expect(book.a.banned).toBe(1);
  });
});

describe('availableSide', () => {
  const side = sides[0];
  it('replaces an unavailable starter with a free player of the same role', () => {
    const out = side.starters[3];
    const book: ConditionBook = { [out.uid]: { fitness: 100, injured: 0, banned: 1, yellows: 0 } };
    const ready = availableSide(side, book);
    expect(ready.starters).toHaveLength(side.starters.length);
    expect(ready.starters.map((p) => p.uid)).not.toContain(out.uid);
    expect(ready.starters[3].role).toBe(out.role);
    expect(new Set([...ready.starters, ...ready.bench].map((p) => p.uid)).size).toBe(side.starters.length + side.bench.length);
    expect(missingCover(side, book)).toEqual([]);
  });
  it('reports a role it cannot cover when the only keeper is injured', () => {
    const keeper = side.starters[0];
    const book: ConditionBook = { [keeper.uid]: { fitness: 100, injured: 2, banned: 0, yellows: 0 } };
    expect(missingCover(side, book)).toEqual(['GK']);
    expect(availableSide(side, book).starters[0].uid).toBe(keeper.uid);
  });
  it('applies mentality within the engine bounds and leaves the input untouched', () => {
    const attacking = availableSide(side, {}, 'attacking');
    const forward = attacking.starters.find((p) => p.role === 'FWD')!;
    const original = side.starters.find((p) => p.uid === forward.uid)!;
    expect(forward.drain).toBeGreaterThan(original.drain);
    for (const p of attacking.starters) {
      expect(p.speed).toBeGreaterThanOrEqual(0.8);
      expect(p.speed).toBeLessThanOrEqual(1.2);
      expect(p.drain).toBeLessThanOrEqual(1.2);
    }
    expect(side.starters.find((p) => p.uid === forward.uid)).toBe(original);
  });
});

describe('season integration', () => {
  it('keeps a suspended player out of the next fixture and returns him afterwards', () => {
    let s = createSeason(sides, '11v11', 31);
    const f0 = next(s);
    const coverRoles = new Set(f0.teams[0].bench.map((p) => p.role));
    const culprit = f0.teams[0].starters.find((p) => coverRoles.has(p.role) && p.role !== 'GK')!;
    const reports = [...f0.teams[0].starters, ...f0.teams[0].bench, ...f0.teams[1].starters, ...f0.teams[1].bench].map((p) =>
      report(p.uid, p.uid === culprit.uid ? 90 : 0, 0, p.uid === culprit.uid),
    );
    s = record(s, { index: 0, seed: f0.seed, mode: 'play', score: [0, 0], goals: [], reports });
    // The club's next fixture is in round 2 (schedule index 2 or 3), which the banned player must miss.
    const nextIndex = schedule.findIndex((pair, i) => i > 0 && pair.some((t) => s.sides[t].starters.some((p) => p.uid === culprit.uid)));
    for (let i = 1; i < nextIndex; i++) {
      const f = next(s);
      s = record(s, { index: i, seed: f.seed, mode: 'sim', score: [0, 0], goals: [] });
    }
    const f = next(s);
    expect([...f.teams[0].starters, ...f.teams[1].starters].map((p) => p.uid)).not.toContain(culprit.uid);
  });
  it('derives condition from the log and survives save validation', () => {
    let s = createSeason(sides, '11v11', 44);
    s = { ...s, mentality: 'attacking' };
    const f = next(s);
    const uid = f.teams[0].starters[2].uid;
    s = record(s, { index: 0, seed: f.seed, mode: 'play', score: [1, 0], goals: [], reports: [report(uid, 90, 1)] });
    expect(conditionAt(s)[uid].yellows).toBe(1);
    expect(conditionAt(s)[uid].fitness).toBeLessThan(100);
    const restored = validateSave(JSON.parse(JSON.stringify(s)));
    expect(conditionAt(restored)).toEqual(conditionAt(s));
    expect(restored.mentality).toBe('attacking');
  });
  it('rejects tampered reports, unknown players and invented tactics', () => {
    const s = createSeason(sides, '11v11', 45);
    const f = next(s);
    const uid = f.teams[0].starters[0].uid;
    const good = record(s, { index: 0, seed: f.seed, mode: 'play', score: [0, 0], goals: [], reports: [report(uid)] });
    expect(() => validateSave({ ...good, log: [{ ...good.log[0], reports: [report('nobody')] }] })).toThrow();
    expect(() => validateSave({ ...good, log: [{ ...good.log[0], reports: [report(uid, 400)] }] })).toThrow();
    expect(() => validateSave({ ...good, mentality: 'reckless' as never })).toThrow();
    expect(() => validateSave({ ...good, start: { nobody: { fitness: 50, injured: 0, banned: 0, yellows: 0 } } })).toThrow();
  });
  it('heals knocks over the summer but carries a ban into the new season', () => {
    let s = createSeason(sides, '11v11', 60);
    const uidBan = sides[0].starters[1].uid,
      uidHurt = sides[0].starters[2].uid;
    for (let i = 0; i < 12; i++) {
      const f = next(s);
      const reports = i === 11 ? [report(uidBan, 90, 0, true)] : [];
      s = record(s, { index: i, seed: f.seed, mode: 'sim', score: [0, 0], goals: [], reports });
    }
    s = { ...s, start: { ...s.start, [uidHurt]: { fitness: 40, injured: 4, banned: 0, yellows: 3 } } };
    const nextYear = rollover(s);
    const book = conditionAt(nextYear);
    expect(book[uidBan]?.banned).toBe(1);
    expect(book[uidHurt]).toBeUndefined();
    expect(validateSave(JSON.parse(JSON.stringify(nextYear))).year).toBe(2);
  });
});
