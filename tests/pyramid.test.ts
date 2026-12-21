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
  buildPyramids,
  continentalPlaces,
  movers,
  playDivision,
  playSeason,
  hasPlayoff,
  hasRelegationPlayoff,
  meetOver,
  playoff,
  PLAYOFF_SIZE,
  promoteAndRelegate,
  type PyramidClub,
  roundRobin,
  simulateScore,
  withGeneratedTiers,
  type Pyramid,
} from '../src/game/pyramid';
import type { Member } from '../src/sim/clubs';

const COUNTRIES = ['England', 'Italy', 'Spain', 'Germany', 'France', 'Portugal', 'Belgium', 'Netherlands', 'Turkey', 'Greece', 'Bulgaria'];
/** An invented roster: eleven countries, four divisions each, `clubs` clubs of 14 players; higher divisions are stronger. */
function roster(clubs = 8): Member[] {
  const out: Member[] = [];
  let id = 0;
  COUNTRIES.forEach((country) =>
    [1, 2, 3, 4].forEach((tier) =>
      Array.from({ length: clubs }, (_, c) => {
        const skill = 18 - tier * 2 + (c % 4) * 0.6;
        for (let i = 0; i < 14; i++)
          out.push([
            String(id++),
            country + ' ' + tier + ' ' + c + ' P' + i,
            country,
            'Division ' + tier,
            'FC ' + country + ' ' + tier + '.' + c,
            i ? 'STC' : 'GK',
            Array(47).fill(Math.round(skill)),
            [i ? 1 : 20, ...Array(14).fill(12)],
            ['1', '0', '', '', 'f', '', '', ''],
          ]);
      }),
    ),
  );
  return out;
}

describe('buildPyramids', () => {
  it('makes one pyramid per country with divisions ranked by strength', () => {
    const { pyramids, excluded } = buildPyramids(roster());
    expect(pyramids.map((p) => p.country)).toEqual([...COUNTRIES].sort());
    expect(excluded).toEqual([]);
    for (const p of pyramids) {
      expect(p.divisions.map((d) => d.name)).toEqual(['Division 1', 'Division 2', 'Division 3', 'Division 4']);
      expect(p.divisions.map((d) => d.tier)).toEqual([1, 2, 3, 4]);
      expect(p.divisions.every((d) => d.clubs.length === 8)).toBe(true);
    }
  });
  it('leaves out short squads and one-club divisions', () => {
    const players = roster(4);
    const short = players.filter((p) => p[2] === 'Bulgaria' && p[3] === 'Division 4' && p[4].endsWith('.0')).slice(0, 5);
    const withoutThem = players.filter((p) => !(p[2] === 'Bulgaria' && p[3] === 'Division 4' && p[4].endsWith('.0')));
    const { pyramids, excluded } = buildPyramids([...withoutThem, ...short]);
    expect(excluded).toEqual(['FC Bulgaria 4.0']);
    expect(pyramids.find((p) => p.country === 'Bulgaria')!.divisions[3].clubs).toHaveLength(3);
    const lone = withoutThem.filter((p) => !(p[2] === 'Bulgaria' && p[3] !== 'Division 1') && !(p[2] === 'Bulgaria' && p[4] !== 'FC Bulgaria 1.0'));
    expect(buildPyramids(lone).pyramids.find((p) => p.country === 'Bulgaria')).toBeUndefined();
  });
});

describe('roundRobin', () => {
  it.each([4, 6, 7, 18, 20])('is a fair double round-robin for %i clubs', (n) => {
    const f = roundRobin(n);
    expect(f).toHaveLength(n * (n - 1));
    expect(new Set(f.map((x) => x.home + '-' + x.away)).size).toBe(n * (n - 1));
    const rounds = new Map<number, number[]>();
    for (const x of f) rounds.set(x.round, [...(rounds.get(x.round) ?? []), x.home, x.away]);
    for (const players of rounds.values()) expect(new Set(players).size).toBe(players.length);
    // Over the season every club plays each rival once at home and once away.
    const home = Array(n).fill(0);
    for (const x of f) home[x.home]++;
    expect(home.every((h) => h === n - 1)).toBe(true);
  });
});

describe('scores and tables', () => {
  it('repeat for a seed and favour strong, home clubs', () => {
    expect(simulateScore(5, 70, 50)).toEqual(simulateScore(5, 70, 50));
    let strong = 0,
      weak = 0,
      home = 0,
      away = 0;
    for (let i = 0; i < 3000; i++) {
      const [a, b] = simulateScore(i, 70, 50);
      strong += a;
      weak += b;
      const [h, w] = simulateScore(i + 9999, 60, 60);
      home += h;
      away += w;
    }
    expect(strong).toBeGreaterThan(weak * 1.4);
    expect(home).toBeGreaterThan(away);
    expect(strong / 3000).toBeGreaterThan(1);
    expect(strong / 3000).toBeLessThan(3.5);
  });
  it('give a consistent table where the strongest club usually wins', () => {
    const { pyramids } = buildPyramids(roster(20));
    const d = pyramids[0].divisions[0];
    const t = playDivision(d, 11);
    expect(t).toHaveLength(20);
    for (const r of t) {
      expect(r.p).toBe(38);
      expect(r.w + r.d + r.l).toBe(38);
      expect(r.pts).toBe(3 * r.w + r.d);
    }
    expect(t.reduce((a, r) => a + r.gf, 0)).toBe(t.reduce((a, r) => a + r.ga, 0));
    expect(playDivision(d, 11)).toEqual(t);
    const strongest = [...d.clubs].sort((a, b) => b.strength - a.strength)[0].name;
    const top5 = t.slice(0, 5).map((r) => r.name);
    expect(top5).toContain(strongest);
  });
});

describe('promotion and relegation', () => {
  const pyramid = (): Pyramid => buildPyramids(roster(10)).pyramids.find((p) => p.country === 'Bulgaria')!;
  it('swaps the same number of clubs between every pair of tiers and keeps sizes', () => {
    const p = pyramid();
    const { season, pyramid: after } = playSeason(p, 3);
    expect(after.divisions.map((d) => d.clubs.length)).toEqual(p.divisions.map((d) => d.clubs.length));
    const all = after.divisions.flatMap((d) => d.clubs.map((c) => c.id));
    expect(new Set(all).size).toBe(all.length);
    expect(new Set(all)).toEqual(new Set(p.divisions.flatMap((d) => d.clubs.map((c) => c.id))));
    expect(season.promoted).toHaveLength(season.relegated.length);
    expect(season.promoted).toHaveLength(3 * movers(p.divisions[0], p.divisions[1]));
    const winnerLower = season.tables['Division 2'][0].name;
    expect(after.divisions[0].clubs.map((c) => c.name)).toContain(winnerLower);
    const last = season.tables['Division 1'].at(-1)!.name;
    expect(after.divisions[1].clubs.map((c) => c.name)).toContain(last);
    expect(after.divisions[0].clubs.map((c) => c.name)).not.toContain(last);
    expect(p.divisions[0].clubs.map((c) => c.name)).toContain(last);
  });
  it('picks continental places from the top of the first division', () => {
    expect(continentalPlaces(20)).toBe(4);
    expect(continentalPlaces(10)).toBe(2);
    expect(continentalPlaces(4)).toBe(1);
    const { season } = playSeason(pyramid(), 3);
    expect(season.continental).toEqual(season.tables['Division 1'].slice(0, 2).map((r) => r.name));
    expect(season.champion).toBe(season.tables['Division 1'][0].name);
  });
  it('lets a middle-tier club go down and another come up in the same summer', () => {
    const p = pyramid();
    const tables = Object.fromEntries(p.divisions.map((d) => [d.name, playDivision(d, 1)]));
    const { pyramid: after } = promoteAndRelegate(p, tables);
    expect(after.divisions[1].clubs).toHaveLength(10);
    expect(after.divisions[1].clubs.filter((c) => !p.divisions[1].clubs.includes(c))).toHaveLength(4);
  });
  it('sorts itself out over thirty seasons: stronger clubs end up in higher divisions', () => {
    let p = pyramid();
    const mean = (d: Pyramid['divisions'][number]) => d.clubs.reduce((a, c) => a + c.strength, 0) / d.clubs.length;
    // Start from a scrambled pyramid by swapping the top and bottom division lists.
    p = { ...p, divisions: p.divisions.map((d, i) => ({ ...d, clubs: p.divisions[3 - i].clubs })) };
    expect(mean(p.divisions[0])).toBeLessThan(mean(p.divisions[3]));
    for (let y = 0; y < 30; y++) p = playSeason(p, y).pyramid;
    expect(mean(p.divisions[0])).toBeGreaterThan(mean(p.divisions[3]));
    expect(p.divisions.every((d) => d.clubs.length === 10)).toBe(true);
  });
});

describe('generated lower tiers', () => {
  const real = () => {
    const p = buildPyramids(roster(10)).pyramids[0];
    return { ...p, divisions: p.divisions.slice(0, 2) };
  };
  it('add two fictional divisions that are weaker and repeatable', () => {
    const p = withGeneratedTiers(real(), 7);
    expect(p.divisions.map((d) => d.tier)).toEqual([1, 2, 3, 4]);
    expect(p.divisions[2].clubs).toHaveLength(10);
    const mean = (d: Pyramid['divisions'][number]) => d.clubs.reduce((a, c) => a + c.strength, 0) / d.clubs.length;
    expect(mean(p.divisions[2])).toBeLessThan(mean(p.divisions[1]));
    expect(mean(p.divisions[3])).toBeLessThan(mean(p.divisions[2]));
    expect(withGeneratedTiers(real(), 7)).toEqual(p);
    expect(withGeneratedTiers(real(), 8)).not.toEqual(p);
    const ids = p.divisions.flatMap((d) => d.clubs.map((c) => c.id));
    const names = p.divisions.flatMap((d) => d.clubs.map((c) => c.name));
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
    expect(withGeneratedTiers(p, 7)).toEqual(p);
  });
  it('run a four-tier country for many seasons without losing or duplicating clubs', () => {
    let p = withGeneratedTiers(real(), 3);
    const all = new Set(p.divisions.flatMap((d) => d.clubs.map((c) => c.id)));
    for (let y = 0; y < 20; y++) {
      const r = playSeason(p, y);
      p = r.pyramid;
      expect(Object.keys(r.season.tables)).toHaveLength(4);
    }
    expect(new Set(p.divisions.flatMap((d) => d.clubs.map((c) => c.id)))).toEqual(all);
    expect(p.divisions.every((d) => d.clubs.length === 10)).toBe(true);
  });
});

describe('reserve sides', () => {
  it('are marked from the roster and never promoted into the top flight', () => {
    const players = roster(10).map((m): Member =>
      m[2] === 'England' && m[3] === 'Division 2' && m[4] === 'FC England 2.0'
        ? [m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], [m[8][0], '1', ...m[8].slice(2)]]
        : m,
    );
    const england = buildPyramids(players).pyramids.find((p) => p.country === 'England')!;
    const reserve = england.divisions[1].clubs.find((c) => c.name === 'FC England 2.0')!;
    expect(reserve.reserve).toBe(true);
    expect(england.divisions[1].clubs.filter((c) => c.reserve)).toHaveLength(1);
    // Make the reserve side the best of the second tier so it would otherwise go up.
    const boosted: Pyramid = {
      ...england,
      divisions: england.divisions.map((d, i) => (i === 1 ? { ...d, clubs: d.clubs.map((c) => (c.reserve ? { ...c, strength: 99 } : c)) } : d)),
    };
    for (let y = 0; y < 10; y++) {
      const r = playSeason(boosted, y);
      expect(r.pyramid.divisions[0].clubs.some((c) => c.reserve)).toBe(false);
      expect(r.season.promoted.filter((m) => m.to === 1)).toHaveLength(movers(boosted.divisions[0], boosted.divisions[1]) + 1);
      expect(r.pyramid.divisions.map((d) => d.clubs.length)).toEqual(boosted.divisions.map((d) => d.clubs.length));
    }
  });
});

describe('promotion playoffs', () => {
  const clubs = (n: number): PyramidClub[] => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, strength: 70 - i * 3 }));
  it('only some countries have one, and it needs a deep enough second tier', () => {
    const england = buildPyramids(roster(10)).pyramids.find((p) => p.country === 'England')!;
    expect(hasPlayoff(england)).toBe(true);
    expect(hasPlayoff({ ...england, country: 'Belgium' })).toBe(false);
    expect(hasPlayoff({ ...england, divisions: england.divisions.map((d, i) => (i === 1 ? { ...d, clubs: d.clubs.slice(0, 6) } : d)) })).toBe(false);
  });
  it('picks one of the four clubs, repeatably, and favours the better seeds', () => {
    const four = clubs(PLAYOFF_SIZE);
    expect(playoff(four, 3)).toBe(playoff(four, 3));
    const wins = new Map<string, number>();
    for (let s = 0; s < 400; s++) wins.set(playoff(four, s).id, (wins.get(playoff(four, s).id) ?? 0) + 1);
    expect([...wins.keys()].every((id) => four.some((c) => c.id === id))).toBe(true);
    expect(wins.get('p0') ?? 0).toBeGreaterThan(wins.get('p3') ?? 0);
  });
  it('adds a third promotion and relegation place in a playoff country and keeps division sizes', () => {
    const england = buildPyramids(roster(10)).pyramids.find((p) => p.country === 'England')!;
    const sizes = england.divisions.map((d) => d.clubs.length);
    for (let y = 0; y < 8; y++) {
      const r = playSeason(england, y);
      const base = movers(england.divisions[0], england.divisions[1]);
      expect(r.season.promoted.filter((m) => m.to === 1)).toHaveLength(base + 1);
      expect(r.season.relegated.filter((m) => m.from === 1)).toHaveLength(base + 1);
      expect(r.pyramid.divisions.map((d) => d.clubs.length)).toEqual(sizes);
      const ids = r.pyramid.divisions.flatMap((d) => d.clubs.map((c) => c.id));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe('country slot counts', () => {
  it('give Belgium one automatic place, Turkey three and the Netherlands one plus a playoff place', () => {
    const all = buildPyramids(roster(12)).pyramids;
    const by = (c: string) => all.find((p) => p.country === c);
    for (const [country, up] of [
      ['Belgium', 1],
      ['Turkey', 3],
      ['Netherlands', 2],
      ['Germany', 2],
    ] as const) {
      const p = by(country);
      if (!p) continue;
      const r = playSeason(p, 4);
      expect(r.season.promoted.filter((m) => m.to === 1)).toHaveLength(up);
      expect(r.season.relegated.filter((m) => m.from === 1)).toHaveLength(up);
      expect(r.pyramid.divisions.map((d) => d.clubs.length)).toEqual(p.divisions.map((d) => d.clubs.length));
    }
  });
});

describe('relegation playoffs', () => {
  const clubs = (n: number): PyramidClub[] => Array.from({ length: n }, (_, i) => ({ id: 'r' + i, name: 'R' + i, strength: 70 - i * 2 }));
  it('only some countries have one', () => {
    const all = buildPyramids(roster(12)).pyramids;
    const has = (c: string) => hasRelegationPlayoff(all.find((p) => p.country === c)!);
    expect(has('Germany')).toBe(true);
    expect(has('France')).toBe(true);
    expect(has('England')).toBe(false);
  });
  it('is a two-leg tie that can go either way and is repeatable', () => {
    const [a, b] = clubs(2);
    expect(meetOver(a, b, 4, 't', 2)).toBe(meetOver(a, b, 4, 't', 2));
    const winners = new Set(Array.from({ length: 60 }, (_, s) => meetOver(a, b, s, 't', 2).id));
    expect(winners.size).toBe(2);
  });
  it('sometimes sends the defender down and the challenger up, always keeping sizes and the same number each way', () => {
    const base = buildPyramids(roster(12)).pyramids.find((p) => p.country === 'Germany')!;
    const sizes = base.divisions.map((d) => d.clubs.length);
    const counts = new Set<number>();
    for (let y = 0; y < 40; y++) {
      const r = playSeason(base, y);
      const up = r.season.promoted.filter((m) => m.to === 1).length;
      expect(r.season.relegated.filter((m) => m.from === 1)).toHaveLength(up);
      expect(r.pyramid.divisions.map((d) => d.clubs.length)).toEqual(sizes);
      const ids = r.pyramid.divisions.flatMap((d) => d.clubs.map((c) => c.id));
      expect(new Set(ids).size).toBe(ids.length);
      counts.add(up);
    }
    const auto = movers(base.divisions[0], base.divisions[1], 'Germany');
    expect(counts).toEqual(new Set([auto, auto + 1]));
  });
});
