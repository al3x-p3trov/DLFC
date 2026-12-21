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
 * Scouting screens: the scouting desk (your chief scout, the assignment in progress, the
 * shortlist and players worth watching) and the report on one player.
 */

import { balance, squadOf, staffOf, valueOf, wageOf } from '../../game/market';
import {
  ASSIGNMENT_COST,
  activeAssignment,
  assign,
  assignmentLength,
  scoutMode,
  setScoutMode,
  type ScoutMode,
  fullReport,
  reportDone,
  scoutedRating,
  SCOUT_ERROR,
  toggleShortlist,
} from '../../game/scouting';
import { headsOf } from '../../game/staffing';
import { yearsLeft } from '../../game/contracts';
import type { Starter } from '../../sim/clubs';
import { bar, esc, money, Page, pips, roleGroup } from './kit';
import type { Ctx, View } from './shell';
import { playerView } from './player';

/** Everyone at the other clubs with the club name. */
const others = (c: Ctx): { p: Starter; club: string }[] => c.s.sides.slice(1).flatMap((x) => squadOf(x).map((p) => ({ p, club: x.name })));

/** The text for a player's scouted rating: one number when exact, otherwise a range. */
const ratingText = (c: Ctx, p: Starter): string => {
  const r = scoutedRating(c.s, p);
  return r.exact ? String(r.estimate) : r.low + '–' + r.high;
};

/** A player card with scouting buttons. */
function card(c: Ctx, page: Page, p: Starter, club: string, listed: boolean): string {
  const done = reportDone(c.s, p.uid);
  const rep = fullReport(c.s, p);
  return `<div ${page.open(() => c.open(playerView(p.uid)))} class="pcard ${roleGroup(p.role)}"><span class="role">${esc(p.role)} · grade ${rep.grade}</span><b>${esc(p.name)}</b><span class="ovr">${ratingText(c, p)}</span><small>${esc(club)} · ${esc(rep.verdict)}${done ? ' · scouted' : ''}</small><div class="row">${page.btn('Report', () => c.open(reportView(p.uid)), 'primary')}${page.btn(listed ? 'Unlist' : 'Shortlist', () => void c.edit((old) => toggleShortlist(old, p.uid)))}</div></div>`;
}

/** The scouting desk. */
export const scoutingView: View = {
  title: 'Scouting',
  render(box, c) {
    const page = new Page();
    const s = c.s;
    const me = s.sides[0];
    const level = staffOf(s, me.id).scout;
    const head = headsOf(s).scout;
    const active = activeAssignment(s);
    const names = new Map(others(c).map(({ p }) => [p.uid, p.name]));
    const list = s.market?.shortlist ?? [];
    const byUid = new Map(others(c).map((x) => [x.p.uid, x]));
    const listed = list.map((u) => byUid.get(u)).filter((x): x is { p: Starter; club: string } => !!x);
    const mode = scoutMode(s);
    const range = mode === 'complete' ? 0 : SCOUT_ERROR[Math.max(0, Math.min(5, level))];
    const best = others(c)
      .filter(({ p }) => !list.includes(p.uid))
      .sort((a, b) => valueOf(b.p) - valueOf(a.p))
      .slice(0, 8);
    page.mount(
      box,
      `<div class="stats-row"><div class="stat"><span>Chief scout</span><b>${esc(head?.name ?? 'Interim head')}</b></div><div class="stat"><span>Network</span><b>${pips(level, 5)}</b></div><div class="stat"><span>Rating guesses are off by</span><b>${range ? '±' + range : 'nothing'}</b></div><div class="stat"><span>A watch takes</span><b>${mode === 'complete' ? 'No watching needed' : assignmentLength(level, mode) + ' fixture' + (assignmentLength(level, mode) === 1 ? '' : 's')}</b></div></div>
      ${active ? `<div class="card"><h4>Watching ${esc(names.get(active.uid) ?? 'a player')}</h4>${bar(((assignmentLength(level, mode) - active.left) / assignmentLength(level, mode)) * 100, 'build')}<p class="dim">${active.left} fixture${active.left === 1 ? '' : 's'} left. The rating becomes exact when the report arrives.</p></div>` : mode === 'complete' ? '' : '<p class="dim">The scout is free. Open a player\'s report and send them to watch him for ' + money(ASSIGNMENT_COST) + '.</p>'}
      <div class="seg" role="group" aria-label="Scouting mode">${(['normal', 'fast', 'complete'] as ScoutMode[]).map((m) => page.btn({ normal: 'Normal', fast: 'Faster', complete: 'Already scouted' }[m], () => void c.edit((old) => setScoutMode(old, m)), m === mode ? 'primary' : '')).join('')}</div><p class="dim">${mode === 'normal' ? "Reports take as long as your scout's level allows." : mode === 'fast' ? "A watch takes a single fixture whatever the scout's level." : 'Every player already has an exact rating: no assignments needed.'}</p>
      <h3>Shortlist (${listed.length})</h3><div class="cards">${listed.map(({ p, club }) => card(c, page, p, club, true)).join('') || '<p class="dim">Nobody yet. Add players from the list below or from Transfers.</p>'}</div>
      <h3>Worth watching</h3><div class="cards">${best.map(({ p, club }) => card(c, page, p, club, false)).join('')}</div>
      <p>${page.btn('Hire a better chief scout', () => c.open(hireScout))}</p>`,
    );
  },
};

import { hireView } from './club';
const hireScout: View = { title: 'Hire', render: (box, c) => hireView('scout').render(box, c) };

/** The report on one player of another club. */
export const reportView = (uid: string): View => ({
  title: 'Scout report',
  render(box, c) {
    const page = new Page();
    const found = others(c).find((x) => x.p.uid === uid);
    if (!found) {
      box.textContent = 'This player is no longer at another club.';
      return;
    }
    const { p, club } = found;
    const s = c.s;
    const rep = fullReport(s, p);
    const active = activeAssignment(s);
    const done = reportDone(s, uid);
    const listed = (s.market?.shortlist ?? []).includes(uid);
    const watch = done
      ? page.btn('Scouted this season', () => {}, '', true)
      : active?.uid === uid
        ? page.btn('Being watched: ' + active.left + ' left', () => {}, '', true)
        : page.btn(
            'Send the scout ' + money(ASSIGNMENT_COST),
            () => void c.deal((old) => assign(old, uid)),
            'primary',
            !!active || balance(s, s.sides[0].id) < ASSIGNMENT_COST,
          );
    page.mount(
      box,
      `<div class="report"><div class="grade g${rep.grade}">${rep.grade}</div><div><h2>${esc(p.name)}</h2><p class="dim">${esc(p.role)} · ${esc(club)}</p></div><div class="ovr big">${ratingText(c, p)}</div></div>
      <div class="stats-row"><div class="stat"><span>Verdict</span><b>${esc(rep.verdict)}</b></div><div class="stat"><span>Against your weakest starter</span><b>${rep.upgrade >= 0 ? '+' : ''}${rep.upgrade}</b></div><div class="stat"><span>Asking price</span><b>${money(rep.price)}</b></div><div class="stat"><span>Value for money</span><b>${rep.value}</b></div><div class="stat"><span>Wage</span><b>${money(wageOf(p))}</b></div><div class="stat"><span>Contract</span><b>${yearsLeft(p)} yr</b></div></div>
      <p>How sure is the scout?</p>${bar(rep.confidence * 100)}<p class="dim">${rep.exact ? 'A full report: the rating is exact.' : 'A rough look: the rating could be a few points either way. Send the scout to make it exact.'}</p>
      <p class="actions">${watch}${page.btn(listed ? 'Take off shortlist' : 'Add to shortlist', () => void c.edit((old) => toggleShortlist(old, uid)))}</p>`,
    );
  },
});
