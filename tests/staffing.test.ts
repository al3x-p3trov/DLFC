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
 * Named staff (hiring heads of departments) and scouting (shortlist, assignments, reports).
 */

import { describe, expect, it } from 'vitest';
import { createSeason, next, record, rollover, type Season } from '../src/game/league';
import { balance, marketOf, parseHire, staffOf } from '../src/game/market';
import { candidates, headsOf, hire, PEOPLE_ROLES } from '../src/game/staffing';
import {
  activeAssignment,
  assign,
  assignmentLength,
  ASSIGNMENT_COST,
  fullReport,
  MAX_SHORTLIST,
  reportDone,
  scoutedRating,
  toggleShortlist,
} from '../src/game/scouting';
import { scoutMode, setScoutMode } from '../src/game/scouting';
import { validateSave } from '../src/game/leagueSave';
import { selectSide, type Member } from '../src/sim/clubs';
import { squadOf } from '../src/game/market';

const club = (name: string, k: number) =>
  Array.from({ length: 16 }, (_, i): Member => [
    String(100 * k + i),
    'Player ' + k + '-' + i,
    'Land',
    'Division',
    name,
    i % 8 === 0 ? 'GK' : 'STC',
    Array(47).fill(10 + (i % 5)),
    [i % 8 === 0 ? 20 : 1, ...Array(14).fill(12)],
    ['123', '0', '', '', 'false', '', '', ''],
  ]);
const fresh = (): Season =>
  createSeason(
    ['East', 'North', 'West', 'South'].map((n, k) => selectSide(club(n, k), '11v11')),
    '11v11',
    21,
  );
const play = (s: Season, n: number): Season => {
  for (let i = 0; i < n; i++) {
    const f = next(s);
    s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [1, 0], goals: [] });
  }
  return s;
};

describe('named staff', () => {
  it('offers four repeatable candidates per people department', () => {
    const s = fresh();
    for (const role of PEOPLE_ROLES) {
      const a = candidates(s, role);
      expect(a).toHaveLength(4);
      expect(candidates(s, role)).toEqual(a);
      for (const c of a) {
        expect(c.ability).toBeGreaterThanOrEqual(1);
        expect(c.ability).toBeLessThanOrEqual(20);
        expect(parseHire(c.id)?.head.name).toBe(c.name);
      }
    }
  });

  it('hires a better head: level rises, fee is paid and the name is recorded', () => {
    const s = fresh();
    const id = s.sides[0].id;
    const best = candidates(s, 'physio').sort((a, b) => b.level - a.level)[0];
    expect(best.level).toBeGreaterThan(staffOf(s, id).physio);
    const r = hire(s, id, best.id);
    if (!r.ok) throw Error(r.reason);
    expect(staffOf(r.season, id).physio).toBe(best.level);
    expect(balance(r.season, id)).toBe(balance(s, id) - best.fee);
    expect(headsOf(r.season).physio?.name).toBe(best.name);
  });

  it('refuses a worse head, a second hire of the same person, a stranger and a broke club', () => {
    const s = fresh();
    const id = s.sides[0].id;
    const best = candidates(s, 'coach').sort((a, b) => b.level - a.level)[0];
    const r = hire(s, id, best.id);
    if (!r.ok) throw Error(r.reason);
    expect(hire(r.season, id, best.id).ok).toBe(false);
    const worse = candidates(r.season, 'coach').find((c) => c.level <= best.level)!;
    expect(hire(r.season, id, worse.id).ok).toBe(false);
    expect(hire(s, id, 'physio|20|Nobody Real').ok).toBe(false);
    const poor = { ...s, market: { ...marketOf(s), budgets: { ...marketOf(s).budgets, [id]: 0 } } };
    expect(hire(poor, id, best.id)).toMatchObject({ ok: false });
  });

  it('keeps the head and level through the summer and still validates', () => {
    const s = fresh();
    const id = s.sides[0].id;
    const best = candidates(s, 'scout').sort((a, b) => b.level - a.level)[0];
    const r = hire(s, id, best.id);
    if (!r.ok) throw Error(r.reason);
    const next1 = rollover(play(r.season, 12));
    expect(staffOf(next1, id).scout).toBe(best.level);
    expect(headsOf(next1).scout?.name).toBe(best.name);
    expect(() => validateSave(JSON.parse(JSON.stringify(next1)))).not.toThrow();
  });

  it('rejects a malformed hire deal in a save', () => {
    const s = fresh();
    const m = marketOf(s);
    const bad = { ...s, market: { ...m, deals: [{ kind: 'hire', uid: 'physio|99|<b>', from: s.sides[0].id, to: s.sides[0].id, fee: 10, round: 0 }] } };
    expect(() => validateSave(JSON.parse(JSON.stringify(bad)))).toThrow();
  });
});

describe('scouting', () => {
  const target = (s: Season) => squadOf(s.sides[1])[3];

  it('assigns the scout, charges for it and allows one assignment at a time', () => {
    const s = fresh();
    const id = s.sides[0].id;
    const p = target(s);
    const r = assign(s, p.uid);
    if (!r.ok) throw Error(r.reason);
    expect(balance(r.season, id)).toBe(balance(s, id) - ASSIGNMENT_COST);
    expect(activeAssignment(r.season)).toEqual({ uid: p.uid, left: assignmentLength(staffOf(s, id).scout) });
    expect(assign(r.season, squadOf(s.sides[2])[3].uid)).toMatchObject({ ok: false });
  });

  it('refuses your own players and strangers', () => {
    const s = fresh();
    expect(assign(s, squadOf(s.sides[0])[2].uid).ok).toBe(false);
    expect(assign(s, 'nobody').ok).toBe(false);
  });

  it('makes the rating exact once the scout has watched long enough', () => {
    let s = fresh();
    const p = target(s);
    const r = assign(s, p.uid);
    if (!r.ok) throw Error(r.reason);
    s = r.season;
    expect(reportDone(s, p.uid)).toBe(false);
    s = play(s, assignmentLength(staffOf(s, s.sides[0].id).scout));
    expect(reportDone(s, p.uid)).toBe(true);
    expect(scoutedRating(s, p).exact).toBe(true);
    expect(fullReport(s, p).confidence).toBe(1);
    expect(assign(s, p.uid).ok).toBe(false);
  });

  it('writes a report with a grade and a verdict', () => {
    const s = fresh();
    const rep = fullReport(s, target(s));
    expect('ABCDE').toContain(rep.grade);
    expect(rep.verdict.length).toBeGreaterThan(0);
    expect(rep.confidence).toBeGreaterThan(0);
    expect(rep.confidence).toBeLessThanOrEqual(1);
  });

  it('toggles the shortlist, caps it and carries it into the next season', () => {
    let s = fresh();
    const p = target(s);
    s = toggleShortlist(s, p.uid);
    expect(marketOf(s).shortlist).toEqual([p.uid]);
    expect(marketOf(toggleShortlist(s, p.uid)).shortlist).toEqual([]);
    const next1 = rollover(play(s, 12));
    expect(marketOf(next1).shortlist).toEqual([p.uid]);
    let full = fresh();
    for (let i = 0; i < MAX_SHORTLIST; i++) full = toggleShortlist(full, 'u' + i);
    expect(() => toggleShortlist(full, 'extra')).toThrow();
  });
});

describe('no season cap', () => {
  it('plays 200 seasons with hires and scouting, stays valid, and the save stops growing', () => {
    let s = fresh();
    let sizeAt50 = 0;
    for (let year = 1; year <= 200; year++) {
      const best = candidates(s, PEOPLE_ROLES[year % 4]).sort((a, b) => b.level - a.level)[0];
      const h = hire(s, s.sides[0].id, best.id);
      if (h.ok) s = h.season;
      const w = assign(s, squadOf(s.sides[1])[3].uid);
      if (w.ok) s = w.season;
      s = rollover(play(s, 12));
      expect(s.year).toBe(year + 1);
      if (year === 50) sizeAt50 = JSON.stringify(s).length;
    }
    const final = validateSave(JSON.parse(JSON.stringify(s)));
    expect(final.year).toBe(201);
    expect(JSON.stringify(final).length).toBeLessThan(sizeAt50 * 1.5);
  });
});

describe('scouting modes', () => {
  const target = (s: Season) => squadOf(s.sides[1])[3];

  it('defaults to normal and can be switched without cost', () => {
    const s = fresh();
    expect(scoutMode(s)).toBe('normal');
    const f = setScoutMode(s, 'fast');
    expect(scoutMode(f)).toBe('fast');
    expect(balance(f, f.sides[0].id)).toBe(balance(s, s.sides[0].id));
    expect(scoutMode(setScoutMode(f, 'normal'))).toBe('normal');
  });

  it('fast mode finishes a watch after a single fixture', () => {
    let s = setScoutMode(fresh(), 'fast');
    const p = target(s);
    const r = assign(s, p.uid);
    if (!r.ok) throw Error(r.reason);
    s = r.season;
    expect(activeAssignment(s)?.left).toBe(1);
    s = play(s, 1);
    expect(reportDone(s, p.uid)).toBe(true);
  });

  it('complete mode makes every player exact, including attributes, and needs no assignments', () => {
    const s = setScoutMode(fresh(), 'complete');
    const p = target(s);
    expect(reportDone(s, p.uid)).toBe(true);
    expect(scoutedRating(s, p).exact).toBe(true);
    expect(activeAssignment(s)).toBeUndefined();
    expect(assign(s, p.uid).ok).toBe(false);
  });

  it('keeps the mode through the summer and in a valid save; rejects a bad mode', () => {
    const s = setScoutMode(fresh(), 'complete');
    expect(scoutMode(rollover(play(s, 12)))).toBe('complete');
    expect(validateSave(JSON.parse(JSON.stringify(s))).market?.scoutMode).toBe('complete');
    const bad = { ...s, market: { ...marketOf(s), scoutMode: 'psychic' } };
    expect(() => validateSave(JSON.parse(JSON.stringify(bad)))).toThrow();
  });
});
