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
import { ageContracts } from '../src/game/contracts';
import { createSeason, next, setTaker, type Season } from '../src/game/league';
import { validateSave } from '../src/game/leagueSave';
import { sell, squadOf } from '../src/game/market';
import { Match } from '../src/sim/match';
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
const set = (s: Season, kind: 'penalty' | 'freeKick' | 'corner', uid?: string): Season => {
  const r = setTaker(s, kind, uid);
  if (!r.ok) throw Error(r.reason);
  return r.season;
};

describe('set-piece takers', () => {
  it('can be named, replaced and cleared, and survive the save check', () => {
    const s = fresh();
    const star = s.sides[0].starters.find((p) => p.role !== 'GK')!;
    const named = set(set(s, 'penalty', star.uid), 'corner', star.uid);
    expect(named.sides[0].takers).toEqual({ penalty: star.uid, corner: star.uid });
    expect(validateSave(JSON.parse(JSON.stringify(named))).sides[0].takers).toEqual(named.sides[0].takers);
    expect(set(named, 'penalty', undefined).sides[0].takers).toEqual({ corner: star.uid });
  });
  it('refuse goalkeepers and strangers, and the save check refuses a stranger too', () => {
    const s = fresh();
    expect(setTaker(s, 'penalty', s.sides[0].starters[0].uid).ok).toBe(false);
    expect(setTaker(s, 'penalty', 'nobody').ok).toBe(false);
    expect(setTaker(s, 'penalty', squadOf(s.sides[1])[3].uid).ok).toBe(false);
    const bad = { ...s, sides: s.sides.map((x, i) => (i === 0 ? { ...x, takers: { penalty: 'ghost' } } : x)) };
    expect(() => validateSave(JSON.parse(JSON.stringify(bad)))).toThrow();
  });
  it('are dropped when the player leaves the club or his contract ends', () => {
    const s = fresh();
    const star = squadOf(s.sides[0]).find((p) => p.role !== 'GK')!;
    const named = { ...set(s, 'freeKick', star.uid), market: { ...s.market!, budgets: { ...s.market!.budgets } } };
    const sold = sell(named, named.sides[0].id, star.uid, named.sides[1].id);
    if (sold.ok) {
      expect(sold.season.sides[0].takers?.freeKick).toBeUndefined();
      expect(validateSave(JSON.parse(JSON.stringify(sold.season))).year).toBe(1);
    }
    const expired = ageContracts(
      { ...named.sides[0], starters: named.sides[0].starters.map((p) => ({ ...p, years: 1 })), bench: named.sides[0].bench.map((p) => ({ ...p, years: 1 })) },
      true,
    ).side;
    const still = new Set(squadOf(expired).map((p) => p.uid));
    for (const uid of Object.values(expired.takers ?? {})) expect(still.has(uid)).toBe(true);
  });
  it('are used by the match for that side when the player is on the pitch, else the usual taker steps up', () => {
    const s = fresh();
    const side = s.sides[0];
    const star = side.starters.filter((p) => p.role !== 'GK')[6];
    const named = set(set(s, 'corner', star.uid), 'penalty', star.uid);
    const f = next(named);
    const m = new Match({ mode: 'match', duration: 30, format: '11v11', difficulty: 'medium', aiOnly: true, replays: false, seed: 1, clubFixture: f.teams });
    const mine = f.teams[0].id === side.id ? 0 : 1;
    const takerFor = (type: 'corner' | 'penalty' | 'freeKick', team: 0 | 1) => {
      const r = { type, team, x: 0, z: 0, takerId: -1 } as never;
      (m as unknown as { beginRestart(r: unknown): void }).beginRestart(r);
      return m.world.players[(r as { takerId: number }).takerId];
    };
    expect(takerFor('corner', mine as 0 | 1).clubPlayerId).toBe(star.uid);
    expect(takerFor('penalty', mine as 0 | 1).clubPlayerId).toBe(star.uid);
    // No free-kick taker named: whoever is nearest, and never a goalkeeper.
    expect(takerFor('freeKick', mine as 0 | 1).isGK).toBe(false);
    // The opponent has no named takers.
    expect(takerFor('corner', (1 - mine) as 0 | 1).clubPlayerId).not.toBe(star.uid);
    // If the named player has been sent off, the fallback is used.
    m.world.players.find((p) => p.clubPlayerId === star.uid)!.sentOff = true;
    expect(takerFor('corner', mine as 0 | 1).clubPlayerId).not.toBe(star.uid);
  });
});
