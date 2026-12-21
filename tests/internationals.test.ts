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
import { drawGroups, GROUP_SIZE, nationalTeams, SQUAD_SIZE, tournament } from '../src/game/internationals';
import type { PyramidClub } from '../src/game/pyramid';
import type { Member } from '../src/sim/clubs';

const nations = (n: number): PyramidClub[] => Array.from({ length: n }, (_, i) => ({ id: 'nation-N' + i, name: 'N' + i, strength: 80 - i * 1.5 }));

describe('nationalTeams', () => {
  it('rates a country by its best players and orders nations strongest first', () => {
    const player = (country: string, skill: number, i: number): Member => [
      String(i),
      country + i,
      country,
      'D',
      'C',
      'STC',
      Array(47).fill(skill),
      Array(15).fill(10),
      ['1', '0', '', '', 'f', '', '', ''],
    ];
    const players = [
      ...Array.from({ length: 40 }, (_, i) => player('Big', 14, i)),
      ...Array.from({ length: SQUAD_SIZE }, (_, i) => player('Small', 10, 100 + i)),
      // Weak extras on top of a strong core must not drag the best-23 average down.
      ...Array.from({ length: 30 }, (_, i) => player('Small', 3, 200 + i)),
    ];
    const teams = nationalTeams(players);
    expect(teams.map((t) => t.name)).toEqual(['Big', 'Small']);
    expect(teams[0].strength).toBe(70);
    expect(teams[1].strength).toBe(50);
  });
});

describe('tournament', () => {
  it('snake-seeds groups of similar strength', () => {
    const groups = drawGroups(nations(12));
    expect(groups).toHaveLength(3);
    expect(groups.every((g) => g.length === GROUP_SIZE)).toBe(true);
    const totals = groups.map((g) => g.reduce((a, n) => a + n.strength, 0));
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThan(5);
  });
  it.each([4, 8, 11, 16, 24])('crowns one winner among %i nations and uses every nation once in the groups', (n) => {
    const t = tournament(nations(n), 3);
    expect(t.groups.flatMap((g) => g.table.map((r) => r.name)).sort()).toEqual(
      nations(n)
        .map((x) => x.name)
        .sort(),
    );
    expect(t.qualified).toContain(t.winner);
    expect(new Set(t.qualified).size).toBe(t.qualified.length);
    expect([2, 4, 8, 16]).toContain(t.qualified.length);
    expect(t.cup.rounds.flat()).toHaveLength(t.qualified.length - 1);
  });
  it('is repeatable and favours strong nations', () => {
    expect(tournament(nations(11), 5)).toEqual(tournament(nations(11), 5));
    const wins = new Map<string, number>();
    for (let s = 0; s < 200; s++) wins.set(tournament(nations(11), s).winner, (wins.get(tournament(nations(11), s).winner) ?? 0) + 1);
    expect(wins.get('N0') ?? 0).toBeGreaterThan(wins.get('N10') ?? 0);
  });
  it('refuses fewer than four nations', () => {
    expect(() => tournament(nations(3), 1)).toThrow();
  });
});
