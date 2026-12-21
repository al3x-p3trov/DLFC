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
import { continentalPhase, knockout, MIN_LEAGUE_PHASE, shootout, worldSeason } from '../src/game/cups';
import { withGeneratedTiers, type Pyramid, type PyramidClub } from '../src/game/pyramid';

const clubs = (n: number): PyramidClub[] => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, name: 'Club ' + i, strength: 80 - i }));

describe('knockout', () => {
  it.each([2, 3, 5, 8, 12, 17, 24, 33])('crowns exactly one winner from %i clubs and plays each club at most once a round', (n) => {
    const cup = knockout(clubs(n), 5);
    const final = cup.rounds.at(-1)!;
    expect(final).toHaveLength(1);
    expect(final[0].winner).toBe(cup.winner);
    for (const round of cup.rounds) {
      const ids = round.flatMap((t) => [t.a, t.b]);
      expect(new Set(ids).size).toBe(ids.length);
    }
    const ties = cup.rounds.flat().length;
    expect(ties).toBe(n - 1);
    expect(cup.byes.length).toBe(n === 2 || (n & (n - 1)) === 0 ? 0 : n - 2 * (n - 2 ** Math.floor(Math.log2(n))));
  });
  it('gives the strongest clubs the byes and is repeatable', () => {
    const cup = knockout(clubs(12), 9);
    expect(cup.byes).toEqual(['c0', 'c1', 'c2', 'c3']);
    expect(cup.rounds[0]).toHaveLength(4);
    expect(knockout(clubs(12), 9)).toEqual(cup);
    expect(knockout(clubs(12), 10)).not.toEqual(cup);
  });
  it('lets the strongest club win more often than a weak one', () => {
    const wins = new Map<string, number>();
    for (let s = 0; s < 300; s++) {
      const w = knockout(clubs(16), s).winner;
      wins.set(w, (wins.get(w) ?? 0) + 1);
    }
    expect(wins.get('c0') ?? 0).toBeGreaterThan(wins.get('c15') ?? 0);
    expect(wins.get('c0') ?? 0).toBeGreaterThan(300 / 16);
  });
  it('settles drawn ties on penalties and two-legged ties on aggregate', () => {
    const all = Array.from({ length: 200 }, (_, s) => knockout(clubs(8), s, true).rounds.flat()).flat();
    const drawn = all.filter((t) => t.score[0] === t.score[1]);
    expect(drawn.length).toBeGreaterThan(0);
    for (const t of drawn) {
      expect(t.pens).toBeDefined();
      expect(t.pens![0]).not.toBe(t.pens![1]);
      expect(t.winner).toBe(t.pens![0] > t.pens![1] ? t.a : t.b);
    }
    for (const t of all.filter((x) => x.score[0] !== x.score[1])) expect(t.pens).toBeUndefined();
  });
  it('refuses a cup of one club', () => {
    expect(() => knockout(clubs(1), 1)).toThrow();
  });
});

describe('shootout', () => {
  it('is repeatable, always decisive and roughly even between equal clubs', () => {
    expect(shootout(4, 60, 60)).toEqual(shootout(4, 60, 60));
    let first = 0;
    for (let s = 0; s < 2000; s++) {
      const [a, b] = shootout(s, 60, 60);
      expect(a).not.toBe(b);
      if (a > b) first++;
    }
    expect(first).toBeGreaterThan(850);
    expect(first).toBeLessThan(1150);
  });
});

describe('worldSeason', () => {
  const pyramids = (): Pyramid[] =>
    ['A', 'B', 'C'].map((country, k) =>
      withGeneratedTiers(
        {
          country,
          divisions: [1, 2].map((tier) => ({
            name: country + ' D' + tier,
            tier,
            clubs: Array.from({ length: 10 }, (_, i) => ({
              id: country + tier + i,
              name: country + ' ' + tier + '.' + i,
              strength: 70 - tier * 6 - i * 0.5 - k,
            })),
          })),
        },
        k,
      ),
    );
  it('plays leagues, domestic cups and a continental cup, keeping every club once', () => {
    const start = pyramids();
    const { pyramids: after, result } = worldSeason(start, 4);
    expect(result.countries).toHaveLength(3);
    for (const c of result.countries) expect(c.cup.rounds.flat()).toHaveLength(39);
    const qualifiedCount = result.countries.reduce(
      (a, c) => a + new Set([...c.season.continental.map((n) => Object.keys(result.names).find((id) => result.names[id] === n)), c.cup.winner]).size,
      0,
    );
    expect(result.continental.rounds.flat()).toHaveLength(qualifiedCount - 1);
    expect(result.names[result.continental.winner]).toBeDefined();
    expect(after.map((p) => p.divisions.flatMap((d) => d.clubs.map((c) => c.id)).sort())).toEqual(
      start.map((p) => p.divisions.flatMap((d) => d.clubs.map((c) => c.id)).sort()),
    );
    expect(worldSeason(start, 4).result).toEqual(result);
  });
});

describe('continentalPhase', () => {
  it('goes straight to a knockout when too few clubs qualify', () => {
    const r = continentalPhase(clubs(MIN_LEAGUE_PHASE - 1), 3);
    expect(r.groups).toEqual([]);
    expect(r.cup.rounds.flat()).toHaveLength(MIN_LEAGUE_PHASE - 2);
  });
  it.each([8, 9, 16, 22, 33])('plays groups of four then a knockout of the top two of each, for %i clubs', (n) => {
    const field = clubs(n);
    const r = continentalPhase(field, 5);
    expect(r.groups).toHaveLength(Math.ceil(n / 4));
    expect(r.groups.flatMap((g) => g.table.map((t) => t.id)).sort()).toEqual(field.map((c) => c.id).sort());
    const through = r.groups.flatMap((g) => g.table.slice(0, 2));
    expect(r.cup.rounds.flat()).toHaveLength(through.length - 1);
    expect(through.map((t) => t.id)).toContain(r.cup.winner);
    expect(continentalPhase(field, 5)).toEqual(r);
  });
});
