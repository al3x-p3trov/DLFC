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
import { createSeason, formationChoices, lineupIssues, next, pickBestXI, record, rollover, setFormation, setSlot, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { bid, MIN_SQUAD, squadOf } from '../src/game/market';
import { FORMATIONS } from '../src/sim/config';
import { Match } from '../src/sim/match';
import { selectSide, type Member } from '../src/sim/clubs';

const POS = [
  'GK',
  'DC',
  'DL',
  'DR',
  'MC',
  'ML',
  'MR',
  'DM',
  'STC',
  'AMC',
  'STC',
  'MC',
  'DC',
  'GK',
  'MC',
  'STC',
  'DC',
  'MC',
  'STC',
  'DL',
  'MR',
  'MC',
  'STC',
  'DC',
];
const INDEX = ['GK', 'SW', 'DL', 'DC', 'DR', 'DM', 'ML', 'MC', 'MR', 'AML', 'AMC', 'AMR', 'STC', 'WBL', 'WBR'];
const club = (name: string, k: number) =>
  selectSide(
    POS.map((pos, i): Member => {
      const ratings = Array(15).fill(0);
      ratings[INDEX.indexOf(pos)] = 20;
      return [String(100 * k + i), name + ' ' + i, 'L', 'D', name, pos, Array(47).fill(8 + ((i * 3 + k) % 8)), ratings, ['1', '0', '', '', 'f', '', '', '']];
    }),
    '11v11',
  );
const fresh = (): Season => createSeason(['A', 'B', 'C', 'D'].map(club), '11v11', 4);
const roles = (s: Season) => s.sides[0].starters.map((p) => p.role).join(',');

describe('formations', () => {
  it('lists every 11v11 shape with eleven slots, one keeper and the default 4-4-2 at index 1', () => {
    const choices = formationChoices(fresh());
    expect(choices.map((c) => c.name)).toEqual(expect.arrayContaining(['4-3-3', '4-4-2', '3-5-2', '5-3-2', '4-5-1']));
    expect(choices[1].name).toBe('4-4-2');
    for (const f of FORMATIONS['11v11']) {
      expect(f.slots).toHaveLength(11);
      expect(f.slots.filter((s) => s.role === 'GK')).toHaveLength(1);
      expect(f.slots[0].role).toBe('GK');
    }
  });
  it('changes only the shape: the same eleven play, in the slots that suit them best, and mismatches are flagged', () => {
    for (const { index, name } of formationChoices(fresh())) {
      const r = setFormation(fresh(), index);
      if (!r.ok) throw Error(name + ': ' + r.reason);
      expect([...r.season.sides[0].starters.map((p) => p.uid)].sort()).toEqual([...fresh().sides[0].starters.map((p) => p.uid)].sort());
      expect(r.season.sides[0].bench).toEqual(fresh().sides[0].bench);
      const slots = FORMATIONS['11v11'][index].slots.map((x) => x.role);
      const wrong = r.season.sides[0].starters.filter((p, i) => p.role !== slots[i]).length;
      expect(lineupIssues(r.season)).toHaveLength(wrong);
      for (const issue of lineupIssues(r.season)) expect(issue.player.role).not.toBe(issue.expected);
      expect(new Set(r.season.sides[0].starters.map((p) => p.uid)).size).toBe(11);
      expect(squadOf(r.season.sides[0])).toHaveLength(squadOf(fresh().sides[0]).length);
      expect(validateSave(JSON.parse(JSON.stringify(r.season))).sides[0].formation).toBe(index);
    }
  });
  it('refuses an unknown shape', () => {
    expect(setFormation(fresh(), 99).ok).toBe(false);
  });
  it('fixes a flagged slot by swapping in another player, or picks the best eleven for the shape', () => {
    const shaped = setFormation(fresh(), 4);
    if (!shaped.ok) throw Error(shaped.reason);
    let s = shaped.season;
    const issues = lineupIssues(s);
    if (issues.length) {
      const bad = issues[0];
      const fix = squadOf(s.sides[0]).find((p) => p.role === bad.expected && !s.sides[0].starters.includes(p));
      if (fix) {
        const r = setSlot(s, bad.slot, fix.uid);
        if (!r.ok) throw Error(r.reason);
        s = r.season;
        expect(s.sides[0].starters[bad.slot].uid).toBe(fix.uid);
        expect(squadOf(s.sides[0])).toHaveLength(squadOf(fresh().sides[0]).length);
        expect(lineupIssues(s).length).toBeLessThan(issues.length);
      }
    }
    expect(setSlot(s, 99, 'x').ok).toBe(false);
    expect(setSlot(s, 0, 'nobody').ok).toBe(false);
    const best = pickBestXI(shaped.season);
    if (!best.ok) throw Error(best.reason);
    expect(lineupIssues(best.season)).toEqual([]);
    expect(() => validateSave(JSON.parse(JSON.stringify(shaped.season)))).not.toThrow();
  });
  it("swaps two starters when a starter is chosen for another starter's slot", () => {
    const s = fresh();
    const [a, b] = [s.sides[0].starters[3], s.sides[0].starters[6]];
    const r = setSlot(s, 3, b.uid);
    if (!r.ok) throw Error(r.reason);
    expect(r.season.sides[0].starters[3].uid).toBe(b.uid);
    expect(r.season.sides[0].starters[6].uid).toBe(a.uid);
  });
  it('is rejected by the save check when out of range', () => {
    const s = fresh();
    expect(() => validateSave(JSON.parse(JSON.stringify({ ...s, sides: s.sides.map((x, i) => (i === 0 ? { ...x, formation: 17 } : x)) })))).toThrow();
  });
  it('is used by the match engine for that side only', () => {
    const r = setFormation(fresh(), 3);
    if (!r.ok) throw Error(r.reason);
    const f = next(r.season);
    const m = new Match({ mode: 'match', duration: 30, format: '11v11', difficulty: 'medium', aiOnly: true, replays: false, seed: 1, clubFixture: f.teams });
    const mine = f.teams[0].formation === 3 ? 0 : 1;
    expect(f.teams[mine].id).toBe(r.season.sides[0].id);
    expect(m.brains[mine].formation.name).toBe('5-3-2');
    expect(m.brains[1 - mine].formation.name).toBe('4-4-2');
  });
  it('survives rollover, transfers and a long season', () => {
    let s = setFormation(fresh(), 2);
    if (!s.ok) throw Error(s.reason);
    let t = s.season;
    for (let year = 0; year < 6; year++) {
      const rival = squadOf(t.sides[1]).find((p) => p.role === 'MID')!;
      const b = bid(t, t.sides[0].id, rival.uid, 1e6);
      if (b.ok) t = b.season;
      for (let i = 0; i < 12; i++) {
        const f = next(t);
        t = record(t, { index: i, seed: f.seed, mode: 'sim', score: [1, 1], goals: [] });
      }
      t = rollover(t);
      expect(roles(t)).toBe(FORMATIONS['11v11'][2].slots.map((x) => x.role).join(','));
      expect(squadOf(t.sides[0]).length).toBeGreaterThanOrEqual(MIN_SQUAD);
      expect(validateSave(JSON.parse(JSON.stringify(t))).year).toBe(year + 2);
    }
  });
});
