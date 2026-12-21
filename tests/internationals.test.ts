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
  autoPick,
  candidates,
  CANDIDATES,
  drawGroups,
  GROUP_SIZE,
  managedTournament,
  nationalTeams,
  SQUAD_SIZE,
  squadProblem,
  tournament,
} from '../src/game/internationals';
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

describe('national management', () => {
  const member = (country: string, i: number, pos: string, skill: number): Member => [
    country + i,
    country + ' Player ' + i,
    country,
    'D',
    'Club ' + (i % 5),
    pos,
    Array(47).fill(skill),
    Array(15).fill(0),
    ['1', '0', '', '', 'f', '', '', ''],
  ];
  const players = (country: string, n: number): Member[] => Array.from({ length: n }, (_, i) => member(country, i, i % 8 === 0 ? 'GK' : 'DC', 6 + (i % 12)));
  it('lists the best players of a country strongest first, up to the limit', () => {
    const all = [...players('Spain', 60), ...players('Chile', 30)];
    const pool = candidates(all, 'Spain');
    expect(pool).toHaveLength(CANDIDATES);
    for (let i = 1; i < pool.length; i++) expect(pool[i - 1].rating).toBeGreaterThanOrEqual(pool[i].rating);
    expect(pool.every((c) => c.name.startsWith('Spain'))).toBe(true);
    expect(candidates(all, 'Chile', 10)).toHaveLength(10);
    expect(candidates(all, 'Nowhere')).toEqual([]);
  });
  it('checks a picked squad: size, duplicates, strangers and goalkeepers', () => {
    const pool = candidates(players('Spain', 60), 'Spain');
    const gks = pool.filter((c) => c.position === 'GK').map((c) => c.uid);
    const outfield = pool.filter((c) => c.position !== 'GK').map((c) => c.uid);
    const good = [...gks.slice(0, 2), ...outfield.slice(0, SQUAD_SIZE - 2)];
    expect(squadProblem(good, pool)).toBeUndefined();
    expect(squadProblem(good.slice(1), pool)).toMatch(/exactly/);
    expect(squadProblem([...good.slice(0, -1), good[0]], pool)).toMatch(/once each/);
    expect(squadProblem([...good.slice(0, -1), 'stranger'], pool)).toMatch(/once each/);
    expect(squadProblem([...gks.slice(0, 1), ...outfield.slice(0, SQUAD_SIZE - 1)], pool)).toMatch(/goalkeepers/);
  });
  it('lets a good squad win more than a bad one and reports the stage reached', () => {
    const all = Array.from({ length: 12 }, (_, k) => players('N' + k, 40).map((m) => ({ ...m, 6: Array(47).fill(10) }) as Member)).flat();
    const teams = nationalTeams(all);
    const pool = candidates(all, 'N3');
    const best = pool.slice(0, SQUAD_SIZE).map((c) => c.uid);
    const worst = pool.slice(-SQUAD_SIZE).map((c) => c.uid);
    let good = 0,
      bad = 0;
    const stages = new Set<string>();
    for (let s = 0; s < 120; s++) {
      const g = managedTournament(teams, 'N3', best, pool, s);
      const b = managedTournament(teams, 'N3', worst.length ? worst : best, pool, s);
      stages.add(g.stage);
      if (g.stage === 'champions') good++;
      if (b.stage === 'champions') bad++;
      expect(g.tournament.winner === 'N3').toBe(g.stage === 'champions');
    }
    expect(good).toBeGreaterThanOrEqual(bad);
    expect([...stages].every((x) => ['champions', 'final', 'semi-final', 'quarter-final', 'last 16', 'knockout', 'groups'].includes(x))).toBe(true);
  });
});

describe('autoPick', () => {
  it('always gives a legal squad when the pool allows it', () => {
    const pool = Array.from({ length: CANDIDATES }, (_, i) => ({
      uid: 'u' + i,
      name: 'P' + i,
      club: 'C',
      position: i % 9 === 8 ? 'GK' : 'MC',
      rating: 90 - i,
    }));
    const picked = autoPick(pool);
    expect(picked).toHaveLength(SQUAD_SIZE);
    expect(squadProblem(picked, pool)).toBeUndefined();
    expect(picked.filter((u) => pool.find((c) => c.uid === u)!.position === 'GK')).toHaveLength(2);
  });
});
