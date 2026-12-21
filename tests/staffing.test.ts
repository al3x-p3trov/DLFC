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
import {
  advertise,
  applicants,
  applicantsDue,
  candidates,
  headsOf,
  hire,
  MAX_APPLICANTS,
  PEOPLE_ROLES,
  sack,
  severance,
  ADVERT_COST,
  type PeopleRole,
} from '../src/game/staffing';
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
import { scoutMode, type ScoutMode } from '../src/game/scouting';
import { inbox } from '../src/game/inbox';
import { scoutingView } from '../src/ui/career/scout';
import type { Ctx } from '../src/ui/career/shell';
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
const fresh = (scouting: ScoutMode = 'normal'): Season =>
  createSeason(
    ['East', 'North', 'West', 'South'].map((n, k) => selectSide(club(n, k), '11v11')),
    '11v11',
    21,
    scouting,
  );
const play = (s: Season, n: number): Season => {
  for (let i = 0; i < n; i++) {
    const f = next(s);
    s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [1, 0], goals: [] });
  }
  return s;
};

/** Advertise a job and let every applicant arrive. */
const advertised = (s: Season, role: PeopleRole): Season => {
  const r = advertise(s, s.sides[0].id, role);
  if (!r.ok) throw Error(r.reason);
  return play(r.season, 12);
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
    const s = advertised(fresh(), 'physio');
    const id = s.sides[0].id;
    const best = candidates(s, 'physio').sort((a, b) => b.level - a.level)[0];
    expect(best.level).toBeGreaterThan(staffOf(s, id).physio);
    const r = hire(s, id, best.id);
    if (!r.ok) throw Error(r.reason);
    expect(staffOf(r.season, id).physio).toBe(best.level);
    expect(marketOf(r.season).deals.at(-1)).toMatchObject({ kind: 'hire', fee: best.fee });
    expect(headsOf(r.season).physio?.name).toBe(best.name);
  });

  it('refuses a worse head, a second hire of the same person, a stranger and a broke club', () => {
    const s = advertised(fresh(), 'coach');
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
    const s = advertised(fresh(), 'scout');
    const id = s.sides[0].id;
    const best = candidates(s, 'scout').sort((a, b) => b.level - a.level)[0];
    const r = hire(s, id, best.id);
    if (!r.ok) throw Error(r.reason);
    const next1 = rollover(r.season);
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

describe('advertising and sacking', () => {
  it('has no applicants until the job is advertised, then they arrive one a matchday', () => {
    const s = fresh();
    const id = s.sides[0].id;
    expect(applicants(s, 'physio')).toEqual([]);
    expect(hire(s, id, candidates(s, 'physio')[3].id)).toMatchObject({ ok: false });
    const ad = advertise(s, id, 'physio');
    if (!ad.ok) throw Error(ad.reason);
    expect(balance(ad.season, id)).toBe(balance(s, id) - ADVERT_COST);
    expect(applicants(ad.season, 'physio')).toHaveLength(1);
    expect(applicantsDue(ad.season, 'physio')).toBe(MAX_APPLICANTS - 1);
    let later = ad.season;
    const seen: number[] = [];
    for (let i = 0; i < 24 && applicants(later, 'physio').length < MAX_APPLICANTS; i++) {
      later = play(later, 1);
      seen.push(applicants(later, 'physio').length);
    }
    expect(applicants(later, 'physio')).toHaveLength(MAX_APPLICANTS);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(applicantsDue(later, 'physio')).toBe(0);
    expect(advertise(ad.season, id, 'physio').ok).toBe(false);
    expect(applicants(ad.season, 'coach')).toEqual([]);
  });
  it('cannot hire an applicant who has not arrived yet', () => {
    const s = fresh();
    const ad = advertise(s, s.sides[0].id, 'coach');
    if (!ad.ok) throw Error(ad.reason);
    const last = candidates(ad.season, 'coach')[3];
    expect(hire(ad.season, s.sides[0].id, last.id).ok).toBe(false);
  });
  it('sacks a head for severance, drops to an interim level 1, keeps it through the summer and validates', () => {
    const s0 = advertised(fresh(), 'physio');
    const id = s0.sides[0].id;
    const best = candidates(s0, 'physio').sort((a, b) => b.level - a.level)[0];
    const h = hire(s0, id, best.id);
    if (!h.ok) throw Error(h.reason);
    expect(staffOf(h.season, id).physio).toBeGreaterThan(1);
    const fee = severance(h.season, 'physio');
    expect(fee).toBeGreaterThan(0);
    const r = sack(h.season, id, 'physio');
    if (!r.ok) throw Error(r.reason);
    expect(staffOf(r.season, id).physio).toBe(1);
    expect(headsOf(r.season).physio).toBeUndefined();
    expect(marketOf(r.season).deals.at(-1)).toMatchObject({ kind: 'sack', fee });
    expect(inbox(r.season).some((m) => /sacked your physio/.test(m.text))).toBe(true);
    expect(sack(r.season, id, 'physio').ok).toBe(false);
    const next1 = rollover(r.season);
    expect(staffOf(next1, id).physio).toBe(1);
    expect(headsOf(next1).physio).toBeUndefined();
    expect(() => validateSave(JSON.parse(JSON.stringify(next1)))).not.toThrow();
    // A better head can be hired again after the advert.
    const again = advertised(next1, 'physio');
    const pick = candidates(again, 'physio').sort((a, b) => b.level - a.level)[0];
    expect(hire(again, id, pick.id).ok).toBe(pick.level > 1);
  });
  it('refuses to sack when broke, when unemployed or for a facility, and rejects bad deals in a save', () => {
    const s = fresh();
    const id = s.sides[0].id;
    const poor = { ...s, market: { ...marketOf(s), budgets: { ...marketOf(s).budgets, [id]: 0 } } };
    expect(sack(poor, id, 'coach')).toMatchObject({ ok: false });
    expect(sack({ ...s, unemployed: true } as Season, id, 'coach').ok).toBe(false);
    expect(sack(s, id, 'academy' as PeopleRole).ok).toBe(false);
    expect(advertise(poor, id, 'coach').ok).toBe(false);
    const m = marketOf(s);
    for (const bad of [
      { kind: 'sack', uid: 'nobody' },
      { kind: 'advert', uid: '<b>' },
    ]) {
      const broken = { ...s, market: { ...m, deals: [{ ...bad, from: id, to: id, fee: 5, round: 0 }] } };
      expect(() => validateSave(JSON.parse(JSON.stringify(broken)))).toThrow();
    }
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
    expect(activeAssignment(r.season)).toEqual({ uid: p.uid, left: assignmentLength(staffOf(s, id).scout), length: assignmentLength(staffOf(s, id).scout) });
    expect(assign(r.season, squadOf(s.sides[2])[3].uid)).toMatchObject({ ok: false });
  });

  it('announces the agreed watch length and keeps it after a scout hire', () => {
    const s0 = fresh();
    const ad = advertise(s0, s0.sides[0].id, 'scout');
    if (!ad.ok) throw Error(ad.reason);
    const s = play(ad.season, 6);
    const p = target(s);
    const r = assign(s, p.uid);
    if (!r.ok) throw Error(r.reason);
    const length = assignmentLength(staffOf(s, s.sides[0].id).scout);
    const hired = hire(r.season, s.sides[0].id, candidates(s, 'scout').sort((a, b) => b.level - a.level)[0].id);
    if (!hired.ok) throw Error(hired.reason);
    const restored = validateSave(JSON.parse(JSON.stringify(hired.season)));
    expect(activeAssignment(restored)).toEqual({ uid: p.uid, length, left: length });
    expect(inbox(restored).map((m) => m.text)).toContain('Your scout is watching ' + p.name + ' for ' + length + ' matchdays.');
    expect(reportDone(play(restored, (length - 1) * 2), p.uid)).toBe(false);
    expect(reportDone(play(restored, length * 2), p.uid)).toBe(true);
    const bad = JSON.parse(JSON.stringify(restored));
    bad.market.deals.find((d: { kind: string }) => d.kind === 'scout').watchLength = 0;
    expect(() => validateSave(bad)).toThrow('Invalid deal');
  });

  it('keeps the scouting desk focused on the assignment and shortlist', () => {
    const box = { innerHTML: '' } as HTMLElement;
    scoutingView.render(box, { s: fresh() } as Ctx);
    expect(box.innerHTML).toContain('Shortlist');
    expect(box.innerHTML).not.toContain('Scouting mode');
    expect(box.innerHTML).not.toContain('A watch takes');
    expect(box.innerHTML).not.toContain('Rating guesses are off by');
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
    s = play(s, assignmentLength(staffOf(s, s.sides[0].id).scout) * 2);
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
      const role = PEOPLE_ROLES[year % 4];
      const ad = advertise(s, s.sides[0].id, role);
      if (ad.ok) s = ad.season;
      const w = assign(s, squadOf(s.sides[1])[3].uid);
      if (w.ok) s = w.season;
      s = play(s, 12);
      const best = candidates(s, role).sort((a, b) => b.level - a.level)[0];
      const h = hire(s, s.sides[0].id, best.id);
      if (h.ok) s = h.season;
      if (year % 7 === 0) {
        const fired = sack(s, s.sides[0].id, role);
        if (fired.ok) s = fired.season;
      }
      s = rollover(s);
      expect(s.year).toBe(year + 1);
      if (year === 50) sizeAt50 = JSON.stringify(s).length;
    }
    const final = validateSave(JSON.parse(JSON.stringify(s)));
    expect(final.year).toBe(201);
    expect(JSON.stringify(final).length).toBeLessThan(sizeAt50 * 1.5);
  });
});

describe('scouting modes', () => {
  it('migrates the former saved scouting setting to the career', () => {
    const s = fresh();
    const legacy = { ...s, scoutMode: undefined, market: { ...marketOf(s), scoutMode: 'fast' } };
    const restored = validateSave(JSON.parse(JSON.stringify(legacy)));
    expect(restored.scoutMode).toBe('fast');
    expect(restored.market?.scoutMode).toBeUndefined();
    expect(scoutMode(rollover(play(restored, 12)))).toBe('fast');
  });

  const target = (s: Season) => squadOf(s.sides[1])[3];

  it('chooses scouting speed when the season is created, defaulting to normal', () => {
    const s = fresh();
    const f = fresh('fast');
    expect(scoutMode(s)).toBe('normal');
    expect(f.scoutMode).toBe('fast');
    expect(balance(f, f.sides[0].id)).toBe(balance(s, s.sides[0].id));
  });

  it('fast mode finishes a watch after a single matchday', () => {
    let s = fresh('fast');
    const p = target(s);
    const r = assign(s, p.uid);
    if (!r.ok) throw Error(r.reason);
    s = r.season;
    expect(activeAssignment(s)?.left).toBe(1);
    s = play(s, 1);
    expect(reportDone(s, p.uid)).toBe(false);
    s = play(s, 1);
    expect(reportDone(s, p.uid)).toBe(true);
  });

  it('complete mode makes every player exact, including attributes, and needs no assignments', () => {
    const s = fresh('complete');
    const p = target(s);
    expect(reportDone(s, p.uid)).toBe(true);
    expect(scoutedRating(s, p).exact).toBe(true);
    expect(activeAssignment(s)).toBeUndefined();
    expect(assign(s, p.uid).ok).toBe(false);
  });

  it('keeps the mode through the summer and in a valid save; rejects a bad mode', () => {
    const s = fresh('complete');
    expect(scoutMode(rollover(play(s, 12)))).toBe('complete');
    expect(validateSave(JSON.parse(JSON.stringify(s))).scoutMode).toBe('complete');
    const bad = { ...s, scoutMode: 'psychic' };
    expect(() => validateSave(JSON.parse(JSON.stringify(bad)))).toThrow();
  });
});
