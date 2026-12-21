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
 * The line-up screen shown before a career match: both teams drawn on a pitch in their formation,
 * with their strength, recent form and who is missing, then Kick off.
 */

import { conditionAt, next } from '../../game/league';
import { scheduleOf } from '../../game/fixtures';
import { ovrOf } from '../../game/market';
import { captainOf } from '../../game/lineups';
import { TALK_NAMES } from '../../game/orders';
import { conditionOf, isAvailable } from '../../game/condition';
import type { ClubSide } from '../../sim/clubs';
import { badge, esc, formOf, Page, roleGroup } from './kit';
import type { View } from './shell';

/** Where a role group stands along the pitch, as a fraction of a team's own half (0 is its goal line). */
const DEPTH = { gk: 0.04, def: 0.17, mid: 0.31, att: 0.44 } as const;

/** SVG dots for one side: `left` teams attack right, the others attack left. */
function dots(side: ClubSide, left: boolean): string {
  const groups: Record<keyof typeof DEPTH, ClubSide['starters']> = { gk: [], def: [], mid: [], att: [] };
  for (const p of side.starters) groups[roleGroup(p.role)].push(p);
  let out = '';
  for (const [g, list] of Object.entries(groups) as [keyof typeof DEPTH, ClubSide['starters']][]) {
    list.forEach((p, i) => {
      const x = (left ? DEPTH[g] : 1 - DEPTH[g]) * 100;
      const y = ((i + 1) / (list.length + 1)) * 60;
      const surname = p.name.split(' ').slice(-1)[0].slice(0, 9);
      out += `<g><title>${esc(p.name)} · ${esc(p.role)} · ${esc(side.name)}</title><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.1" class="position-marker role-${g}" stroke="#fff" stroke-width=".4"/><text x="${x.toFixed(1)}" y="${(y + 4.6).toFixed(1)}" text-anchor="middle" font-size="2.2" fill="#fff">${esc(surname)}</text></g>`;
    });
  }
  return out;
}

/** The pre-match screen. */
export const lineupView: View = {
  title: 'Line-up',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const schedule = scheduleOf(s);
    if (s.log.length >= schedule.length) {
      box.textContent = 'The season is complete.';
      return;
    }
    const f = next(s);
    const [h, a] = schedule[f.index];
    const home = f.reverse ? f.teams[1] : f.teams[0],
      away = f.reverse ? f.teams[0] : f.teams[1];
    const book = conditionAt(s);
    const missing = s.sides[0].starters.concat(s.sides[0].bench).filter((q) => !isAvailable(conditionOf(book, q.uid)));
    const rate = (side: ClubSide) => Math.round(side.starters.reduce((t, q) => t + ovrOf(q), 0) / Math.max(1, side.starters.length));
    const formBox = (i: number) =>
      formOf(s, i, schedule)
        .map((x) => `<i class="form ${x}">${x}</i>`)
        .join('') || '<span class="dim">no matches yet</span>';
    p.mount(
      box,
      `<div class="lineup-head"><div>${badge(home.name, 44)}<b>${esc(home.name)}</b><small>Rating ${rate(home)}</small><span>${formBox(h)}</span></div><span class="vs">v</span><div>${badge(away.name, 44)}<b>${esc(away.name)}</b><small>Rating ${rate(away)}</small><span>${formBox(a)}</span></div></div>
      <p class="actions">${f.managed ? p.btn('Kick off', () => c.play(), 'primary') : ''}${p.btn('Simulate instead', () => void c.simulate(false))}</p>
      <svg class="pitch" viewBox="0 0 100 60" role="img" aria-label="Starting line-ups, home on the left and away on the right"><rect width="100" height="60" fill="#166534"/><g fill="none" stroke="#86efac" stroke-width=".4"><rect x=".5" y=".5" width="99" height="59"/><path d="M50 .5v59"/><circle cx="50" cy="30" r="7"/><rect x=".5" y="18" width="12" height="24"/><rect x="87.5" y="18" width="12" height="24"/></g>${dots(home, true)}${dots(away, false)}</svg>
      <p class="position-key"><span class="role-gk">GK · Goalkeeper</span><span class="role-def">DEF · Defender</span><span class="role-mid">MID · Midfielder</span><span class="role-att">FWD · Forward</span></p>
      <p class="dim">Team talk: ${s.talk ? esc(TALK_NAMES[s.talk]) : 'none (set one in Team management, Dressing room)'}.</p>
      ${captainOf(s) ? `<p class="dim">Captain: ${esc(captainOf(s)!.name)}.</p>` : ''}
      ${missing.length ? `<p class="warn">Missing from your squad: ${esc(missing.map((q) => q.name).join(', '))}.</p>` : '<p class="dim">Your whole squad is available.</p>'}`,
    );
  },
};
