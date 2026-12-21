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
import { careerDivisions, careerLeague, startCareer } from '../src/ui/career/start';
import { createSeason, record, schedule, next } from '../src/game/league';
import { selectSide, type Member } from '../src/sim/clubs';
import { groupClubs } from '../src/ui/roster';
import { topScorers } from '../src/ui/career/compete';
import { matchdayAt } from '../src/game/fixtures';
import type { Ctx } from '../src/ui/career/shell';
import { calendarView, fixturesView, statsView, tableView } from '../src/ui/career/stats';
import { academyView, clubView, developmentView, squadView, teamView } from '../src/ui/career/club';
import { marketView } from '../src/ui/career/market';
import { managerView } from '../src/ui/career/manager';
import { hubView } from '../src/ui/career/hub';
import { clubValue } from '../src/game/clubInfo';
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

  it('formats money as k, m and bn with sign', () => {
    expect(money(1234567)).toBe('1.23bn');
    expect(money(83082)).toBe('83.08m');
    expect(money(-1500)).toBe('-1.5m');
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

  it('keeps the simulation roles and roster positions in the correct colour groups', () => {
    expect(['GK', 'DEF', 'MID', 'FWD', 'Goalkeeper', 'Defender', 'Midfielder', 'Forward'].map(roleGroup)).toEqual([
      'gk',
      'def',
      'mid',
      'att',
      'gk',
      'def',
      'mid',
      'att',
    ]);
    expect(['SW', 'DL', 'DC', 'DR', 'DM', 'ML', 'MC', 'MR', 'AML', 'AMC', 'AMR', 'STC', 'WBL', 'WBR'].map(roleGroup)).toEqual([
      'def',
      'def',
      'def',
      'def',
      'mid',
      'mid',
      'mid',
      'mid',
      'att',
      'att',
      'att',
      'att',
      'def',
      'def',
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

  it('shows only the active career competition screens', () => {
    const box = { innerHTML: '' } as HTMLElement;
    statsView.render(box, {} as Ctx);
    expect(box.innerHTML).toContain('>League table<');
    expect(box.innerHTML).toContain('Fixtures and results');
    expect(box.innerHTML).toContain('Calendar');
    expect(box.innerHTML).not.toContain('National leagues');
  });

  it('offers the six hub menus and their live sub-screens', () => {
    const s = createSeason(
      ['East', 'North', 'West', 'South'].map((n) => selectSide(club(n), '5v5')),
      '5v5',
      9,
    );
    const box = { innerHTML: '' } as HTMLElement;
    const ctx = { s } as Ctx;
    hubView.render(box, ctx);
    expect(box.innerHTML.match(/class="tile"/g)).toHaveLength(6);
    for (const title of ['Team management', 'Player development', 'Statistics', 'Transfers', 'My club', 'My profile'])
      expect(box.innerHTML).toContain('>' + title + '<');
    for (const [view, titles] of [
      [teamView, ['Squad', 'Tactics', 'Set pieces', 'Line-up']],
      [developmentView, ['Training', 'Academy']],
      [statsView, ['League table', 'Fixtures and results', 'Calendar', 'Team stats', 'Your players', 'League leaders', 'Records', 'Compare players']],
      [marketView, ['Search', 'Shortlist', 'Contracts', 'Free agents', 'Loans', 'Scouting', 'Sell']],
      [clubView, ['Finances', 'Stadium', 'Staff', 'Board', 'Inbox']],
      [managerView, ['Manager jobs', 'Backup and restore', 'Reputation', 'Leave the career']],
    ] as const) {
      view.render(box, ctx);
      for (const title of titles) expect(box.innerHTML).toContain('>' + title + '<');
    }
    calendarView.render(box, ctx);
    expect(box.innerHTML).toContain('Week 6 · Matchday 6');
    expect(box.innerHTML.match(/<b>Upcoming<\/b>/g)).toHaveLength(12);
    expect(box.innerHTML).toContain('Summer transfer window');
    expect(box.innerHTML).toContain('Training:');
  });

  it('shows the next division, matchday, club crests and current league positions on the hub', () => {
    const sides = ['East', 'North', 'West', 'South'].map((n) => selectSide(club(n, 'Second Division'), '11v11'));
    let s = createSeason(sides, '11v11', 9);
    const box = { innerHTML: '' } as HTMLElement;
    hubView.render(box, { s } as Ctx);
    expect(box.innerHTML).toContain('Second Division');
    expect(box.innerHTML).toContain('Matchday 1');
    expect(box.innerHTML).toContain('East badge');
    expect(box.innerHTML).toContain('North badge');
    expect(box.innerHTML).toContain('League position 1');
    expect(box.innerHTML).toContain('League position 2');
    expect(box.innerHTML).toContain('Kick off');
    expect(box.innerHTML).toContain('Fan approval');
    expect(box.innerHTML).toContain('50%');
    expect(box.innerHTML).toContain('Club value');
    expect(box.innerHTML).toContain(money(clubValue(s)));
    expect(box.innerHTML).toContain('East Stadium');
    const f = next(s);
    s = record(s, { index: f.index, seed: f.seed, mode: 'sim', score: [1, 0], goals: [] });
    hubView.render(box, { s } as Ctx);
    expect(box.innerHTML).toContain('Matchday 1');
    expect(box.innerHTML).toContain('Simulate');
    expect(box.innerHTML).not.toContain('Kick off');
  });

  it('opens the actual league standings from Statistics', () => {
    const box = { innerHTML: '' } as HTMLElement;
    statsView.render(box, {} as Ctx);
    expect(box.innerHTML).toContain('League table');
    const sides = ['East', 'North', 'West', 'South'].map((n) => selectSide(club(n), '11v11'));
    tableView.render(box, { s: createSeason(sides, '11v11', 9) } as Ctx);
    expect(box.innerHTML).toContain('class="league"');
    for (const side of sides) expect(box.innerHTML).toContain(side.name);
  });

  it('shows starters and reserves in separate lists of player cards with contracts, wages and fitness', () => {
    const sides = ['East', 'North', 'West', 'South'].map((n) => selectSide(club(n), '5v5'));
    const s = createSeason(sides, '5v5', 5);
    const reserve = s.sides[0].bench[0];
    s.start = { [reserve.uid]: { fitness: 65, injured: 2, banned: 1, yellows: 0 } };
    const box = { innerHTML: '' } as HTMLElement;
    squadView.render(box, { s } as Ctx);
    const [starters, reserves] = box.innerHTML.split('<h3>Reserves</h3>');
    expect(starters).toContain('aria-label="Starting line-up"');
    expect(reserves).toContain('aria-label="Reserves"');
    expect(starters).not.toContain(reserve.name + '</button>');
    expect(reserves).toContain(reserve.name + '</button>');
    expect(reserves).toContain('Weekly wage');
    expect(reserves).toContain('Contract years left');
    expect(reserves).toContain('pc-ovr');
    expect(reserves).toContain('Fitness 65 percent');
    expect(reserves).toContain('Injured 2');
    expect(reserves).toContain('Banned 1');
    expect(box.innerHTML.match(/class="btn squad-player"/g)).toHaveLength(11);
  });

  it('keeps squad and academy previews read-only', () => {
    const s = createSeason(
      ['East', 'North', 'West', 'South'].map((n) => selectSide(club(n), '5v5')),
      '5v5',
      9,
    );
    const box = { innerHTML: '' } as HTMLElement;
    squadView.render(box, { s, preview: true } as Ctx);
    expect(box.innerHTML).toContain(s.sides[0].starters[0].name);
    expect(box.innerHTML).not.toContain('squad-player');
    academyView.render(box, { s, preview: true } as Ctx);
    expect(box.innerHTML).toContain('Academy level');
    expect(box.innerHTML).not.toContain('Upgrade the academy');
  });

  it('labels both league fixtures in a round with the same matchday number', () => {
    expect(schedule.map((_, i) => matchdayAt(i))).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
    const sides = ['East', 'North', 'West', 'South'].map((n) => selectSide(club(n), '11v11'));
    const box = { innerHTML: '' } as HTMLElement;
    fixturesView.render(box, { s: createSeason(sides, '11v11', 5) } as Ctx);
    expect(box.innerHTML.match(/Matchday 1</g)).toHaveLength(2);
    expect(box.innerHTML.match(/Matchday 6</g)).toHaveLength(2);
    expect(box.innerHTML).not.toContain('Fixture 12');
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
  it('combines roster and generated divisions in the country selector with no default league', () => {
    const clubs = groupClubs([...club('East', 'First'), ...club('West', 'Second')]);
    expect(careerDivisions(clubs, '')).toEqual([]);
    expect(careerLeague(clubs, 'Land', '', 9).size).toBe(0);
    expect(careerDivisions(clubs, 'Land')).toEqual([
      'First',
      'Second',
      'Third Division (generated)',
      'Fourth Division (generated)',
      'Fifth Division (generated)',
    ]);
    expect([...careerLeague(clubs, 'Land', 'Second', 9).keys()]).toEqual(['Land / Second / West']);
    expect(careerLeague(clubs, 'Land', 'Fourth Division (generated)', 9).size).toBe(16);
  });

  it('builds a season of every club in the chosen league', () => {
    const all = [
      ...club('East'),
      ...club('North'),
      ...club('West'),
      ...club('South'),
      ...club('Fifth'),
      ...club('Short').slice(0, 5),
      ...club('Other', 'Elsewhere'),
    ];
    const clubs = groupClubs(all);
    const home = [...clubs.values()].find((p) => p[0][4] === 'East')!;
    const s = startCareer(home, clubs, '11v11', 9);
    expect(s.sides).toHaveLength(6);
    const short = s.sides.find((side) => side.name === 'Short')!;
    expect(short.starters).toHaveLength(11);
    expect(short.starters.some((p) => p.uid.startsWith('g:'))).toBe(true);
    expect(s.sides[0].name).toBe('East');
    expect(s.sides.map((x) => x.name)).not.toContain('Other');
    expect(s.seed).toBe(9);
    expect(startCareer(home, clubs, '11v11', 9, 'complete').scoutMode).toBe('complete');
  });

  it('links the chosen real division with the other real division and the generated tiers', () => {
    const world = groupClubs([...club('East', 'First'), ...club('West', 'First'), ...club('North', 'Second'), ...club('South', 'Second')]);
    const home = [...world.values()][0];
    const s = startCareer(home, world, '5v5', 9, 'normal', world);
    expect(s.pyramid?.divisions.map((d) => d.tier)).toEqual([1, 2, 3, 4, 5]);
    expect(s.pyramid?.divisions.filter((d) => d.clubs.length === 16)).toHaveLength(3);
    expect(s.pyramid?.divisions.find((d) => d.tier === s.pyramid?.activeTier)?.clubs).toEqual([]);
  });

  it('refuses a league with no rival, while two clubs are enough for a round robin', () => {
    const clubs = groupClubs([...club('East'), ...club('North')]);
    expect(startCareer([...clubs.values()][0], clubs, '11v11').sides).toHaveLength(2);
    const alone = groupClubs(club('East'));
    expect(() => startCareer([...alone.values()][0], alone, '11v11')).toThrow();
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

describe('generated crests and faces', () => {
  it('draws the same crest and face every time, and varies between clubs and players', async () => {
    const { badge, face } = await import('../src/ui/career/kit');
    expect(badge('Alpha FC')).toBe(badge('Alpha FC'));
    expect(new Set(['Alpha FC', 'Beta Town', 'Gamma United', 'Delta City', 'Eta Rovers', 'Zeta Athletic'].map((n) => badge(n))).size).toBe(6);
    expect(face('p1')).toBe(face('p1'));
    expect(new Set(Array.from({ length: 12 }, (_, i) => face('player-' + i)).map((x) => x)).size).toBeGreaterThan(8);
    expect(face('"><script>alert(1)</script>')).not.toContain('<script>');
  });
});
