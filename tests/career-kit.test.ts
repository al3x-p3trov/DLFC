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
 * Career UI building blocks: escaping, badges, ratings, button wiring strings, form and the new
 * career start.
 */

import { describe, expect, it } from 'vitest';
import { badge, esc, formOf, money, Page, pips, ring, roleGroup } from '../src/ui/career/kit';
import { startCareer } from '../src/ui/career/start';
import { createSeason, record, schedule, next } from '../src/game/league';
import { selectSide, type Member } from '../src/sim/clubs';
import { groupClubs } from '../src/ui/roster';
import { topScorers } from '../src/ui/career/compete';
import { cleanLogoMap, setLogos } from '../src/ui/logos';

const club = (name: string, league = 'Division') =>
  Array.from({ length: 11 }, (_, i): Member => [
    name + i,
    'Player ' + i,
    'Land',
    league,
    name,
    i ? 'STC' : 'GK',
    Array(47).fill(12),
    [i ? 1 : 20, ...Array(14).fill(12)],
    ['123', '0', '', '', 'false', '', '', ''],
  ]);

describe('career kit', () => {
  it('escapes every HTML special character', () => {
    expect(esc('<img src=x onerror="a()">&\'')).toBe('&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;');
  });

  it('never lets a hostile club name break out of a badge', () => {
    expect(badge('"><script>alert(1)</script>')).not.toContain('<script>');
  });

  it('formats money in thousands with grouping and sign', () => {
    expect(money(1234567)).toBe('1,234,567k');
    expect(money(-50)).toBe('-50k');
  });

  it('draws one pip per level and fills the earned ones', () => {
    const html = pips(2, 5);
    expect(html.match(/<i/g)).toHaveLength(5);
    expect(html.match(/class="on"/g)).toHaveLength(2);
  });

  it('clamps fitness rings and picks a tone', () => {
    expect(ring(140)).toContain('--v:100');
    expect(ring(60)).toContain('mid');
    expect(ring(20)).toContain('low');
  });

  it('groups roles for card colours', () => {
    expect([roleGroup('GK'), roleGroup('DC'), roleGroup('WBL'), roleGroup('MC'), roleGroup('AMR'), roleGroup('STC')]).toEqual([
      'gk',
      'def',
      'def',
      'mid',
      'att',
      'att',
    ]);
  });

  it('gives each button and select a unique key and escapes labels', () => {
    const p = new Page();
    const a = p.btn('<b>Go</b>', () => {});
    const b = p.btn('Two', () => {}, 'primary', true);
    expect(a).toContain('&lt;b&gt;Go&lt;/b&gt;');
    expect(a.match(/data-k="(\w+)"/)![1]).not.toBe(b.match(/data-k="(\w+)"/)![1]);
    expect(b).toContain('disabled');
    expect(
      p.select(
        'Pos',
        [
          ['a', 'A'],
          ['b', '<B>'],
        ],
        'b',
        () => {},
      ),
    ).toContain('<option value="b" selected>&lt;B&gt;</option>');
  });

  it('lists the last results of one club as W, D, L', () => {
    const sides = ['East', 'North', 'West', 'South'].map((n) => selectSide(club(n), '11v11'));
    let s = createSeason(sides, '11v11', 5);
    for (let i = 0; i < 4; i++) {
      const f = next(s);
      s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: i === 0 ? [2, 0] : [1, 1], goals: [] });
    }
    const form = formOf(s, 0, schedule);
    expect(form.length).toBeGreaterThan(0);
    expect(form.every((x) => 'WDL'.includes(x))).toBe(true);
  });
});

describe('startCareer', () => {
  it('builds a four-club season around the chosen club from the same league', () => {
    const all = [...club('East'), ...club('North'), ...club('West'), ...club('South'), ...club('Other', 'Elsewhere')];
    const clubs = groupClubs(all);
    const home = [...clubs.values()].find((p) => p[0][4] === 'East')!;
    const s = startCareer(home, clubs, '11v11', 9);
    expect(s.sides).toHaveLength(4);
    expect(s.sides[0].name).toBe('East');
    expect(s.sides.map((x) => x.name)).not.toContain('Other');
    expect(s.seed).toBe(9);
  });

  it('refuses a league with fewer than four playable clubs', () => {
    const clubs = groupClubs([...club('East'), ...club('North')]);
    expect(() => startCareer([...clubs.values()][0], clubs, '11v11')).toThrow();
  });
});

describe('topScorers', () => {
  it('counts goals per player and club, skips own goals and sorts most first', () => {
    const sides = ['East', 'North', 'West', 'South'].map((n) => selectSide(club(n), '11v11'));
    let s = createSeason(sides, '11v11', 5);
    const f0 = next(s);
    s = record(s, {
      index: f0.index,
      seed: f0.seed,
      mode: 'sim',
      score: [2, 1],
      goals: [
        { minute: 10, team: 0, name: 'Ace', ownGoal: false },
        { minute: 20, team: 0, name: 'Ace', ownGoal: false },
        { minute: 30, team: 1, name: 'Bob', ownGoal: false },
        { minute: 40, team: 1, name: 'Cy', ownGoal: true },
      ],
    });
    const top = topScorers(s);
    expect(top[0]).toMatchObject({ name: 'Ace', goals: 2 });
    expect(top.map((x) => x.name)).toEqual(['Ace', 'Bob']);
  });
});

describe('club logos', () => {
  it('keeps plain image paths and drops anything unsafe', () => {
    expect(cleanLogoMap({ A: 'a.png', B: '../x.png', C: 'https://evil/x.png', D: 'dir/d.svg', E: 'e.png?x=1', F: 5 })).toEqual({ A: 'a.png', D: 'dir/d.svg' });
  });

  it('shows the logo image when one is set and the generated badge otherwise', () => {
    setLogos({ 'Real FC': 'real.png' });
    expect(badge('Real FC')).toContain('<img');
    expect(badge('Real FC')).toContain('data/logos/real.png');
    expect(badge('Other FC')).toContain('<svg');
    setLogos({});
  });
});
