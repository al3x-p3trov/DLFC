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
 * Generated clubs: deterministic squads that fit the match engine, created clubs and season start.
 */

import { describe, expect, it } from 'vitest';
import { cleanShort, createdLeague, generatedLeague, generatedPlayer, generatedSquad, tierName, validClubName } from '../src/game/generate';
import { strength, selectSide } from '../src/sim/clubs';
import { startCareer } from '../src/ui/career/start';
import { validateSave } from '../src/game/leagueSave';

describe('generated squads', () => {
  it('are repeatable and rebuildable from the uid alone', () => {
    const a = generatedSquad('X', 'Belgium', 4, 77);
    expect(generatedSquad('X', 'Belgium', 4, 77)).toEqual(a);
    expect(generatedPlayer(a[5][0])![6]).toEqual(a[5][6]);
    expect(generatedPlayer(a[5][0])![1]).toBe(a[5][1]);
  });

  it('have two keepers, eighteen unique players and legal attributes', () => {
    const a = generatedSquad('X', 'Belgium', 3, 5);
    expect(a).toHaveLength(18);
    expect(new Set(a.map((p) => p[0])).size).toBe(18);
    expect(a.filter((p) => p[7][0] >= 15)).toHaveLength(2);
    for (const p of a) {
      expect(p[6]).toHaveLength(47);
      expect(p[6].every((v) => v >= 1 && v <= 20)).toBe(true);
    }
  });

  it('get weaker with the tier and still fit both formats', () => {
    const avg = (t: 3 | 4 | 5) => {
      const s = generatedSquad('X', 'B', t, 9);
      return s.reduce((n, p) => n + strength(p), 0) / s.length;
    };
    expect(avg(3)).toBeGreaterThan(avg(4));
    expect(avg(4)).toBeGreaterThan(avg(5));
    expect(() => selectSide(generatedSquad('X', 'B', 5, 1), '11v11')).not.toThrow();
    expect(() => selectSide(generatedSquad('X', 'B', 5, 1), '5v5')).not.toThrow();
  });

  it('rejects malformed uids', () => {
    for (const u of ['', 'g:9:1:1', 'g:3:x:1', 'g:3:1:99', '123']) expect(generatedPlayer(u)).toBeUndefined();
  });
});

describe('leagues and created clubs', () => {
  it('builds distinct clubs with distinct names and players', () => {
    const l = generatedLeague('Spain', 4, 12, 6);
    expect(l.size).toBe(6);
    expect(new Set([...l.keys()].map((k) => k.split(' / ')[2])).size).toBe(6);
    expect(new Set([...l.values()].flatMap((s) => s.map((p) => p[0]))).size).toBe(6 * 18);
  });

  it('starts a career with the created club first and fifteen generated rivals, valid to save', () => {
    const { key, clubs } = createdLeague({ name: 'Harbour Town', short: 'hbt', country: 'Wales', tier: 5 }, 3);
    const s = startCareer(clubs.get(key)!, clubs, '11v11', 8);
    expect(s.sides).toHaveLength(16);
    expect(s.sides[0].name).toBe('Harbour Town');
    expect(validateSave(JSON.parse(JSON.stringify(s))).year).toBe(1);
    expect(tierName(5)).toContain('Fifth');
  });

  it('validates names and short codes', () => {
    expect(validClubName('Harbour Town')).toBe(true);
    expect(validClubName("St. John's-on-Sea")).toBe(true);
    expect(validClubName('<b>x</b>')).toBe(false);
    expect(validClubName('A')).toBe(false);
    expect(() => createdLeague({ name: '<img>', short: '', country: 'X', tier: 3 }, 1)).toThrow();
    expect(cleanShort('hb!t', 'Harbour')).toBe('HBT');
    expect(cleanShort('', 'Harbour')).toBe('HAR');
  });
});
