/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/** Saved line-ups and the captain. */

import { describe, expect, it } from 'vitest';
import { createSeason, setFormation, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import {
  rankMismatches,
  rankOfPlayer,
  setRank,
  captainOf,
  deleteLineup,
  loadLineup,
  lineupsOf,
  MAX_LINEUPS,
  saveLineup,
  setCaptain,
} from '../src/game/lineups';
import { squadOf } from '../src/game/market';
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
const fresh = (): Season =>
  createSeason(
    ['A', 'B', 'C', 'D'].map((n, k) => club(n, k)),
    '11v11',
    4,
  );
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw Error((r as unknown as { reason: string }).reason);
  return r as Extract<T, { ok: true }>;
};

describe('saved line-ups', () => {
  it('saves, loads and deletes, keeping the formation and the eleven', () => {
    const base = fresh();
    const shaped = ok(setFormation(base, 3)).season;
    const saved = ok(saveLineup(shaped)).season;
    expect(lineupsOf(saved)).toHaveLength(1);
    const other = ok(setFormation(saved, 0)).season;
    const back = ok(loadLineup(other, 0)).season;
    expect(back.sides[0].formation).toBe(3);
    expect(back.sides[0].starters.map((p) => p.uid)).toEqual(shaped.sides[0].starters.map((p) => p.uid));
    expect(squadOf(back.sides[0])).toHaveLength(squadOf(base.sides[0]).length);
    expect(lineupsOf(ok(deleteLineup(saved, 0)).season)).toHaveLength(0);
    expect(deleteLineup(saved, 5).ok).toBe(false);
  });
  it('fills the slot of a player who has left with the best of that role', () => {
    const saved = ok(saveLineup(fresh())).season;
    const gone = saved.sides[0].starters[4];
    const without = {
      ...saved,
      sides: saved.sides.map((x, i) =>
        i === 0 ? { ...x, starters: x.starters.map((p) => (p.uid === gone.uid ? x.bench[0] : p)), bench: x.bench.slice(1) } : x,
      ),
    };
    const r = ok(loadLineup(without, 0));
    expect(r.season.sides[0].starters).toHaveLength(11);
    expect(new Set(r.season.sides[0].starters.map((p) => p.uid)).size).toBe(11);
    expect(r.message).toContain('Loaded');
  });
  it('keeps at most five and rejects names or shapes that are malformed in a save', () => {
    let s = fresh();
    for (let i = 0; i < MAX_LINEUPS; i++) s = ok(saveLineup(s)).season;
    expect(new Set(lineupsOf(s).map((l) => l.name)).size).toBe(MAX_LINEUPS);
    expect(saveLineup(s).ok).toBe(false);
    expect(() => validateSave(JSON.parse(JSON.stringify(s)))).not.toThrow();
    const bad = { ...s, lineups: [{ name: '<b>', formation: 1, starters: s.lineups![0].starters }] };
    expect(() => validateSave(JSON.parse(JSON.stringify(bad)))).toThrow();
    const short = { ...s, lineups: [{ name: 'x', formation: 1, starters: ['a'] }] };
    expect(() => validateSave(JSON.parse(JSON.stringify(short)))).toThrow();
  });
});

describe('captain', () => {
  it('names and clears a captain from the squad only', () => {
    const s = fresh();
    const who = s.sides[0].bench[0];
    const named = ok(setCaptain(s, who.uid)).season;
    expect(captainOf(named)?.uid).toBe(who.uid);
    expect(() => validateSave(JSON.parse(JSON.stringify(named)))).not.toThrow();
    expect(captainOf(ok(setCaptain(named, undefined)).season)).toBeUndefined();
    expect(setCaptain(s, 'nobody').ok).toBe(false);
  });
});

describe('squad ranks', () => {
  it('suggests ranks by rating, lets the manager override them, and validates saves', () => {
    const s = fresh();
    const squad = squadOf(s.sides[0]).sort((a, b) => a.uid.localeCompare(b.uid));
    const ranks = new Set(squad.map((p) => rankOfPlayer(s, p.uid)));
    expect(ranks.has('key')).toBe(true);
    const who = squad[0];
    const set = ok(setRank(s, who.uid, 'prospect')).season;
    expect(rankOfPlayer(set, who.uid)).toBe('prospect');
    expect(() => validateSave(JSON.parse(JSON.stringify(set)))).not.toThrow();
    expect(setRank(s, 'nobody', 'key').ok).toBe(false);
    expect(setRank(s, who.uid, 'star' as never).ok).toBe(false);
    expect(() => validateSave(JSON.parse(JSON.stringify({ ...s, ranks: { x: 'star' } })))).toThrow();
    expect(rankMismatches(s)).toEqual([]);
  });
});
