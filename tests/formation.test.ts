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
import { createSeason, formationChoices, next, record, rollover, setFormation, type Season } from '../src/game/league';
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
  it('rebuilds the managed eleven for the chosen shape, keeping it legal and saved', () => {
    for (const { index, name } of formationChoices(fresh())) {
      const r = setFormation(fresh(), index);
      if (!r.ok) throw Error(name + ': ' + r.reason);
      expect(roles(r.season)).toBe(FORMATIONS['11v11'][index].slots.map((x) => x.role).join(','));
      expect(new Set(r.season.sides[0].starters.map((p) => p.uid)).size).toBe(11);
      expect(squadOf(r.season.sides[0])).toHaveLength(squadOf(fresh().sides[0]).length);
      expect(validateSave(JSON.parse(JSON.stringify(r.season))).sides[0].formation).toBe(index);
    }
  });
  it('refuses an unknown shape, or one the squad cannot fill', () => {
    expect(setFormation(fresh(), 99).ok).toBe(false);
    const thin = fresh();
    const noMid = { ...thin, sides: thin.sides.map((x, i) => (i === 0 ? { ...x, bench: x.bench.filter((p) => p.role !== 'MID') } : x)) };
    const r = setFormation(noMid, 2);
    expect(r.ok).toBe(false);
  });
  it('is rejected by the save check when out of range', () => {
    const s = fresh();
    expect(() => validateSave(JSON.parse(JSON.stringify({ ...s, sides: s.sides.map((x, i) => (i === 0 ? { ...x, formation: 17 } : x)) })))).toThrow();
    expect(() => validateSave(JSON.parse(JSON.stringify({ ...s, sides: s.sides.map((x, i) => (i === 0 ? { ...x, formation: 0 } : x)) })))).toThrow(); // roles no longer match 4-3-3 slots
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
