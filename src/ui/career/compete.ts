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

import { schedule, standings, type Season } from '../../game/league';
import { pyramidPanel } from '../pyramidPanel';
import { verdictOf } from '../../game/board';
import { badge, esc, formOf, Page } from './kit';
import type { View } from './shell';
import { statsView } from './stats';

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
        ${p.tile('Stats', 'Teams, players, leaders and records', () => c.open(statsView))}
        ${p.tile('National leagues', 'Pyramids, cups and the tournament', () => c.open(nationalView))}
      </div>`,
    );
  },
};

/** The league's top scorers so far (own goals excluded), most goals first. */
export function topScorers(s: Season, limit = 5): { name: string; club: string; goals: number }[] {
  const tally = new Map<string, { name: string; club: string; goals: number }>();
  for (const r of s.log) {
    const sides = schedule[r.index];
    for (const g of r.goals) {
      if (g.ownGoal) continue;
      const club = s.sides[sides[g.team]].name;
      const key = club + '|' + g.name;
      const row = tally.get(key) ?? { name: g.name, club, goals: 0 };
      row.goals += 1;
      tally.set(key, row);
    }
  }
  return [...tally.values()].sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name)).slice(0, limit);
}

/** The end-of-season summary: final table, your record, top scorers. */
export const summaryView: View = {
  title: 'Season summary',
  render(box, c) {
    const s = c.s;
    const table = standings(s);
    const mine = table.find((t) => t.i === 0)!;
    const place = table.findIndex((t) => t.i === 0);
    const champs = table[0];
    const scorers = topScorers(s);
    const p = new Page();
    p.mount(
      box,
      `<div class="next-card"><p class="eyebrow">Season ${s.year}</p><h2>${place === 0 ? 'Champions!' : ['', '2nd', '3rd', '4th'][place] + ' place'}</h2><p class="dim">${esc(champs.name)} won the league with ${champs.pts} points.</p></div>
      <div class="stats-row"><div class="stat"><span>Played</span><b>${mine.p}</b></div><div class="stat"><span>Won / drawn / lost</span><b>${mine.w} / ${mine.d} / ${mine.l}</b></div><div class="stat"><span>Goals</span><b>${mine.gf} – ${mine.ga}</b></div><div class="stat"><span>Points</span><b>${mine.pts}</b></div></div>
      ${boardLine(s)}
      <h3>Top scorers</h3>${scorers.length ? `<ul class="rows">${scorers.map((x) => `<li><span>${esc(x.name)} <span class="dim">${esc(x.club)}</span></span><b>${x.goals}</b></li>`).join('')}</ul>` : '<p class="dim">No goals were scored.</p>'}
      <h3>Final table</h3>${tableHtml(s)}
      <p class="actions">${p.btn('Start next season', () => void c.nextSeason(), 'primary')}</p>`,
    );
  },
};

/** The board's verdict for the summary, or nothing when unemployed. */
function boardLine(s: Season): string {
  const v = verdictOf(s);
  if (!v) return '';
  const text = {
    delighted: 'The board is delighted.',
    satisfied: 'The board is satisfied.',
    worried: 'The board is worried and expects improvement.',
    warning: 'The board has given you a final warning.',
    sacked: 'The board has sacked you. You will need a new club.',
  }[v.verdict];
  return `<div class="card"><h4>Board verdict</h4><p>${esc(text)} <span class="dim">Confidence ${v.confidence}%.</span></p></div>`;
}

/** The four-club table with form dots. */
function tableHtml(s: Season): string {
  const rows = standings(s)
    .map((t, i) => {
      const form = formOf(s, t.i, schedule)
        .map((x) => `<i class="form ${x}">${x}</i>`)
        .join('');
      return `<tr class="${t.i === 0 ? 'me' : ''}${i === 0 && s.log.length >= 12 ? ' champ' : ''}"><td>${i + 1}</td><td class="club">${badge(t.name, 24)} ${esc(t.name)}</td><td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.gf - t.ga}</td><td><b>${t.pts}</b></td><td>${form}</td></tr>`;
    })
    .join('');
  return `<table class="league"><thead><tr><th></th><th>Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th><th>Form</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** The four-club table with form dots. */
export const tableView: View = {
  title: 'League table',
  render(box, c) {
    box.innerHTML = tableHtml(c.s);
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
