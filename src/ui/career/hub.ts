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
 * The career hub: the next-match card, the league at a glance and the tiles that open every other
 * screen (Club, Market, Competitions, Manager).
 */

import { next, schedule, standings } from '../../game/league';
import { inbox } from '../../game/inbox';
import { badge, esc, formOf, Page } from './kit';
import type { Ctx, View } from './shell';
import { clubView, inboxView, squadView } from './club';
import { pressCard } from './board';
import { marketView } from './market';
import { competitionsView, summaryView } from './compete';
import { managerView } from './manager';
import { lineupView } from './lineup';

/** The first screen of a career. */
export const hubView: View = {
  title: 'Career hub',
  render(box, c) {
    const page = new Page();
    const s = c.s;
    const complete = s.log.length >= 12;
    let card: string;
    if (s.unemployed) {
      card = `<div class="next-card"><p class="eyebrow">Unemployed</p><h2>You have no club</h2><p class="dim">Clubs offer jobs before a season starts. Open Manager → Jobs to see them.</p><p>${page.btn('Find a job', () => c.open(managerView), 'primary')}</p></div>`;
    } else if (complete) {
      const top = standings(s)[0];
      card = `<div class="next-card"><p class="eyebrow">Season ${s.year} complete</p><h2>${esc(top.name)} are champions</h2><p class="dim">Contracts run down, youngsters grow and the new season has a new fixture list.</p><p class="actions">${page.btn('Season summary', () => c.open(summaryView), 'primary')}${page.btn('Start next season', () => void c.nextSeason())}</p></div>`;
    } else {
      const f = next(s);
      const [h, a] = schedule[f.index];
      card = `<div class="next-card"><p class="eyebrow">Next match · fixture ${s.log.length + 1} of 12</p>
        <div class="versus"><div>${badge(s.sides[h].name, 64)}<b>${esc(s.sides[h].name)}</b></div><span class="vs">v</span><div>${badge(s.sides[a].name, 64)}<b>${esc(s.sides[a].name)}</b></div></div>
        <p class="actions">${f.managed ? page.btn('Play match', () => c.open(lineupView), 'primary') : ''}${page.btn('Simulate', () => void c.simulate(false))}${page.btn('Holiday to end', () => void c.simulate(true))}</p></div>`;
    }
    const last = s.log[s.log.length - 1];
    const lastLine = last
      ? `<p class="last">Last: ${esc(s.sides[schedule[last.index][0]].name)} ${last.score[0]} – ${last.score[1]} ${esc(s.sides[schedule[last.index][1]].name)}</p>`
      : '';
    const form = formOf(s, 0, schedule)
      .map((x) => `<i class="form ${x}">${x}</i>`)
      .join('');
    const table = standings(s)
      .map(
        (t, i) =>
          `<tr class="${t.i === 0 ? 'me' : ''}"><td>${i + 1}</td><td>${esc(t.name)}</td><td>${t.p}</td><td>${t.gf - t.ga}</td><td><b>${t.pts}</b></td></tr>`,
      )
      .join('');
    const unread = inbox(s).length;
    page.mount(
      box,
      `${card}${pressCard(c, page)}${lastLine}
      <div class="tiles four">
        ${page.tile('Club', 'Finances, academy, stadium, staff, inbox, team', () => c.open(clubView))}
        ${page.tile('Market', 'Transfers, sell, contracts, free agents', () => c.open(marketView))}
        ${page.tile('Competitions', 'Table, fixtures, national leagues', () => c.open(competitionsView))}
        ${page.tile('Manager', 'Jobs, backup, leave the career', () => c.open(managerView))}
      </div>
      <div class="tiles two">
        ${page.tile('Squad', 'Fitness, injuries, contracts', () => c.open(squadView))}
        ${page.tile('Inbox', unread + (unread === 1 ? ' message' : ' messages'), () => c.open(inboxView))}
      </div>
      <div class="mini"><h3>League ${form ? `<span class="forms" aria-label="Recent form">${form}</span>` : ''}</h3><table><thead><tr><th></th><th>Club</th><th>P</th><th>GD</th><th>Pts</th></tr></thead><tbody>${table}</tbody></table></div>`,
    );
  },
};

export type { Ctx };
