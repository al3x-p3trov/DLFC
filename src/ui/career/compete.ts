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
 * Season summary: final standings, league top scorers and board verdict.
 */

import { ordinal, standings, type Season } from '../../game/league';
import { scheduleOf } from '../../game/fixtures';
import { verdictOf } from '../../game/board';
import { esc, Page } from './kit';
import type { View } from './shell';
import { tableHtml } from './stats';

/** The league's top scorers so far (own goals excluded), most goals first. */
export function topScorers(s: Season, limit = 5): { name: string; club: string; goals: number }[] {
  const schedule = scheduleOf(s);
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
      `<div class="next-card"><p class="eyebrow">Season ${s.year}</p><h2>${place === 0 ? 'Champions!' : ordinal(place + 1) + ' place'}</h2><p class="dim">${esc(champs.name)} won the league with ${champs.pts} points.</p></div>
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
