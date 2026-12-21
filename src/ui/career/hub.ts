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
 * The career hub: the next-match card and the tiles that open every other
 * screen (team, development, statistics, transfers, club and manager).
 */

import { conditionAt, next, standings } from '../../game/league';
import { conditionOf } from '../../game/condition';
import { windowStatus } from '../../game/world';
import { squadOf } from '../../game/market';
import { matchdayAt, scheduleOf } from '../../game/fixtures';
import { careerDivision } from '../../game/careerPyramid';
import { currentWeek, transferWindow } from '../../game/calendar';
import { badge, esc, money, Page } from './kit';
import { clubValue, fanApproval, stadiumNameOf } from '../../game/clubInfo';
import type { Ctx, View } from './shell';
import { clubView, developmentView, teamView } from './club';
import { pressCard } from './board';
import { marketView } from './market';
import { summaryView } from './compete';
import { statsView } from './stats';
import { managerView } from './manager';
import { lineupView } from './lineup';

/** The first screen of a career. */
export const hubView: View = {
  title: 'Career hub',
  render(box, c) {
    const page = new Page();
    const s = c.s;
    const schedule = scheduleOf(s);
    const complete = s.log.length >= schedule.length;
    const book = conditionAt(s);
    const unavailable = squadOf(s.sides[0]).filter((q) => {
      const k = conditionOf(book, q.uid);
      return k.injured > 0 || k.banned > 0;
    }).length;
    let card: string;
    if (s.unemployed) {
      card = `<div class="next-card"><p class="eyebrow">Unemployed</p><h2>You have no club</h2><p class="dim">Clubs offer jobs before a season starts. Open My profile → Manager jobs to see them.</p><p>${page.btn('Find a job', () => c.open(managerView), 'primary')}</p></div>`;
    } else if (complete) {
      const top = standings(s)[0];
      card = `<div class="next-card"><p class="eyebrow">Season ${s.year} complete</p><h2>${esc(top.name)} are champions</h2><p class="dim">Contracts run down, youngsters grow and the new season has a new fixture list.</p><p class="actions">${page.btn('Season summary', () => c.open(summaryView), 'primary')}${page.btn('Start next season', () => void c.nextSeason())}</p></div>`;
    } else {
      const f = next(s);
      const [h, a] = schedule[f.index];
      const table = standings(s);
      const division = careerDivision(s);
      const club = (i: number) =>
        `<div>${badge(s.sides[i].name, 64)}<b>${esc(s.sides[i].name)}</b><small>League position ${table.findIndex((t) => t.i === i) + 1}</small></div>`;
      card = `<div class="next-card hub-match">
        <div class="hub-match-info"><p class="eyebrow">${esc(division)}</p><h2>Matchday ${matchdayAt(f.index, s.sides.length)}</h2>
        <p class="dim">Week ${currentWeek(s).number} · ${transferWindow(s) ? (transferWindow(s) === 'summer' ? 'Summer' : 'Winter') + ' transfer window' : 'Transfer window closed'}</p>
        <p class="actions">${f.managed ? page.btn('Kick off', () => c.open(lineupView), 'primary') : ''}${page.btn('Simulate', () => void c.simulate(false), f.managed ? '' : 'primary')}${page.btn('Holiday to end', () => void c.simulate(true))}</p></div>
        <div class="versus">${club(h)}<span class="vs">v</span>${club(a)}</div></div>`;
    }
    const last = s.log.filter((r) => schedule[r.index].includes(0)).at(-1) ?? s.log.at(-1);
    const lastLine = last
      ? `<p class="last">Last: ${esc(s.sides[schedule[last.index][0]].name)} ${last.score[0]} – ${last.score[1]} ${esc(s.sides[schedule[last.index][1]].name)}</p>`
      : '';
    page.mount(
      box,
      `${card}${pressCard(c, page)}${lastLine}
      <div class="tiles hub-grid">
        ${page.tile('Team management', 'Squad, tactics and line-up', () => c.open(teamView), unavailable ? `<span class="pip-badge red" title="${unavailable} injured or suspended">${unavailable}</span>` : '')}
        ${page.tile('Player development', 'Training and academy', () => c.open(developmentView))}
        ${page.tile('Statistics', 'League, fixtures and player records', () => c.open(statsView))}
        ${page.tile('Transfers', 'Search, contracts and scouting', () => c.open(marketView), `<span class="pip-badge ${windowStatus(s).open ? 'green' : 'grey'}" title="${esc(windowStatus(s).label)}"></span>`)}
        ${page.tile('My club', 'Finances, stadium, staff and inbox', () => c.open(clubView))}
        ${page.tile('My profile', 'Jobs, reputation and backup', () => c.open(managerView))}
      </div>
      ${s.unemployed ? '' : `<div class="hub-ticker" aria-label="Club information"><div><span>Fan approval</span><strong>${fanApproval(s)}%</strong></div><div><span>Club value</span><strong>${money(clubValue(s))}</strong></div><div><span>Stadium</span><strong>${esc(stadiumNameOf(s.sides[0]))}</strong></div><div><span>Division</span><strong>${esc(careerDivision(s))}</strong></div></div>`}`,
    );
  },
};

export type { Ctx };
