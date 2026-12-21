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
 * Competition screens: the Competitions menu, the league table with form, the fixture list with
 * scorers, and the national leagues and international tournament preview.
 */

import { schedule, standings } from '../../game/league';
import { pyramidPanel } from '../pyramidPanel';
import { badge, esc, formOf, Page } from './kit';
import type { View } from './shell';

/** The Competitions menu. */
export const competitionsView: View = {
  title: 'Competitions',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `<div class="tiles three">
        ${p.tile('League table', 'Standings and form', () => c.open(tableView))}
        ${p.tile('Fixtures', 'Results and scorers', () => c.open(fixturesView))}
        ${p.tile('National leagues', 'Pyramids, cups and the tournament', () => c.open(nationalView))}
      </div>`,
    );
  },
};

/** The four-club table with form dots. */
export const tableView: View = {
  title: 'League table',
  render(box, c) {
    const s = c.s;
    const rows = standings(s)
      .map((t, i) => {
        const form = formOf(s, t.i, schedule)
          .map((x) => `<i class="form ${x}">${x}</i>`)
          .join('');
        return `<tr class="${t.i === 0 ? 'me' : ''}"><td>${i + 1}</td><td class="club">${badge(t.name, 24)} ${esc(t.name)}</td><td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.gf - t.ga}</td><td><b>${t.pts}</b></td><td>${form}</td></tr>`;
      })
      .join('');
    box.innerHTML = `<table class="league"><thead><tr><th></th><th>Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th><th>Form</th></tr></thead><tbody>${rows}</tbody></table>`;
  },
};

/** All twelve fixtures: played ones show the score and scorers. */
export const fixturesView: View = {
  title: 'Fixtures',
  render(box, c) {
    const s = c.s;
    box.innerHTML = `<ul class="fixtures">${schedule
      .map(([h, a], i) => {
        const r = s.log[i];
        const scorers = r ? r.goals.map((g) => g.minute + "' " + esc(g.name) + (g.ownGoal ? ' (og)' : '')).join(', ') : '';
        return `<li class="${r ? 'done' : ''}"><small>Fixture ${i + 1}</small><div class="line"><span>${esc(s.sides[h].name)}</span><b>${r ? r.score[0] + ' – ' + r.score[1] : 'v'}</b><span>${esc(s.sides[a].name)}</span></div>${scorers ? `<small class="dim">${scorers}</small>` : ''}</li>`;
      })
      .join('')}</ul>`;
  },
};

/** National leagues, cups and the international tournament, from the bundled database. */
export const nationalView: View = {
  title: 'National leagues',
  render(box, c) {
    const panel = pyramidPanel(c.players) as HTMLDetailsElement;
    panel.open = true;
    box.replaceChildren(panel);
  },
};
