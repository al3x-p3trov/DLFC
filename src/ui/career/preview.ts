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
 * Read-only preview of an unsaved career. It shares the squad, academy and finance views with
 * the live career so the information on the preview is exactly what the manager starts with.
 */

import type { Season } from '../../game/league';
import { squadOf, staffOf } from '../../game/market';
import { SCOUT_MODE_LABELS, scoutMode } from '../../game/scouting';
import type { Member } from '../../sim/clubs';
import { academyView, financesView, squadView } from './club';
import { badge, esc, Page } from './kit';
import type { Ctx, View } from './shell';

/** Show the selected club before saving anything; only the Start career button may commit it. */
export function mountCareerPreview(
  box: HTMLElement,
  s: Season,
  country: string,
  division: string,
  players: Member[],
  back: () => void,
  start: () => Promise<void>,
): void {
  const me = s.sides[0];
  const staff = staffOf(s, me.id);
  const title = document.createElement('h2');
  const nav = Object.assign(document.createElement('button'), { className: 'btn small', textContent: 'Back' });
  const head = Object.assign(document.createElement('header'), { className: 'preview-head' });
  head.append(nav, title);
  const content = document.createElement('div');
  box.replaceChildren(head, content);
  const unavailable = () => {
    throw Error('Start the career before making changes.');
  };
  const ctx: Ctx = {
    s,
    players,
    preview: true,
    open,
    home: overview,
    refresh: overview,
    note: unavailable,
    edit: unavailable,
    deal: unavailable,
    simulate: unavailable,
    play: unavailable,
    nextSeason: unavailable,
    leave: back,
    replace: unavailable,
  };
  const club: View = {
    title: 'Club',
    render(panel) {
      panel.innerHTML = `<div class="preview-club">${badge(me.name, 72)}<div><h3>${esc(me.name)}</h3><p>${esc(country)} · ${esc(division)}</p></div></div>
        <div class="stats-row"><div class="stat"><span>Players</span><b>${squadOf(me).length}</b></div><div class="stat"><span>Stadium level</span><b>${staff.stadium}</b></div><div class="stat"><span>Academy level</span><b>${staff.academy}</b></div></div>`;
    },
  };
  function open(view: View): void {
    title.textContent = 'Preview · ' + view.title;
    nav.onclick = overview;
    view.render(content, ctx);
    nav.focus();
  }
  function overview(): void {
    title.textContent = 'Career preview';
    nav.onclick = back;
    const p = new Page();
    p.mount(
      content,
      `<div class="preview-club">${badge(me.name, 72)}<div><h3>${esc(me.name)}</h3><p>${esc(country)} · ${esc(division)}</p><p class="dim">${esc(s.format)} · Scouting: ${SCOUT_MODE_LABELS[scoutMode(s)]}</p></div></div>
        <p class="dim">Explore the club before starting your career.</p>
        <div class="tiles two">${p.tile('Club', 'Club information', () => open(club))}${p.tile('Squad', 'Starting line-up and reserves', () => open(squadView))}${p.tile('Finances', 'Starting budget and wages', () => open(financesView))}${p.tile('Academy', 'Youth players and facilities', () => open(academyView))}</div>
        <div class="preview-start"><p>Your season begins when you start the career.</p>${p.btn('Start career', () => void start(), 'primary')}</div>`,
    );
  }
  overview();
  nav.focus();
}
