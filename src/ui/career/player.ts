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
 * The player screen: card numbers, attributes with scouting fog for players at other clubs, best
 * positions, form and morale, contract and value, and a link to scouting.
 */

import { yearsLeft } from '../../game/contracts';
import { balance, squadOf, valueOf, wageOf } from '../../game/market';
import { conditionAt } from '../../game/league';
import { conditionOf } from '../../game/condition';
import { ATTRIBUTE_GROUPS, SIX, bestPositions, cardOf, fogged, moodOf } from '../../game/profile';
import { reportDone, SCOUT_ERROR, toggleShortlist } from '../../game/scouting';
import { staffOf } from '../../game/market';
import { generatedPlayer } from '../../game/generate';
import { rosterNow } from '../../game/rosterData';
import { bar, esc, money, Page, ring, roleGroup } from './kit';
import type { View } from './shell';
import { reportView } from './scout';

/** The tone class of an attribute value: low, middling, good, excellent. */
const tone = (v: number): string => (v >= 17 ? 'x4' : v >= 13 ? 'x3' : v >= 8 ? 'x2' : 'x1');

/** The screen for one player, by uid. */
export const playerView = (uid: string): View => ({
  title: 'Player',
  render(box, c) {
    const s = c.s;
    const sideIndex = s.sides.findIndex((x) => squadOf(x).some((p) => p.uid === uid));
    const p = sideIndex >= 0 ? squadOf(s.sides[sideIndex]).find((q) => q.uid === uid) : undefined;
    if (!p) {
      box.textContent = 'This player is no longer at a club in your league.';
      return;
    }
    const page = new Page();
    const roster = rosterNow();
    const member = roster?.players.find((m) => m[0] === uid) ?? c.players.find((m) => m[0] === uid) ?? generatedPlayer(uid, s.sides[sideIndex].name);
    const own = sideIndex === 0;
    const scouted = own || reportDone(s, uid);
    const fog = scouted ? 0 : Math.ceil(SCOUT_ERROR[Math.max(0, Math.min(5, staffOf(s, s.sides[0].id).scout))] / 4);
    const card = member ? cardOf(member, roster?.fc?.[uid]) : undefined;
    const overall = p.ovr ?? card?.overall ?? 50;
    const mood = moodOf(s, uid, overall);
    const cond = conditionOf(conditionAt(s), uid);
    const six = card
      ? `<div class="six">${SIX.map((k, i) => {
          const r = fogged(card.six[i], fog * 4, 99);
          return `<div><span>${k}</span><b>${fog ? r.low + '–' + r.high : card.six[i]}</b>${bar(card.six[i])}</div>`;
        }).join('')}</div>`
      : '';
    const attrs =
      member && roster
        ? ATTRIBUTE_GROUPS.filter((g) => g.name !== 'Goalkeeping' || p.role === 'GK')
            .map(
              (g) =>
                `<div class="attrs"><h4>${g.name}</h4>${roster.attributes
                  .slice(g.from, g.to)
                  .map((name, i) => {
                    const v = member[6][g.from + i];
                    const r = fogged(v, fog);
                    return `<div class="attr"><span>${esc(name)}</span><b class="${tone(v)}">${fog ? r.low + '–' + r.high : v}</b></div>`;
                  })
                  .join('')}</div>`,
            )
            .join('')
        : '<p class="dim">No attribute data for this player.</p>';
    const positions =
      member && roster
        ? bestPositions(member, roster.positions)
            .map((x) => `<span class="tag">${esc(x.label)} ${x.rating}</span>`)
            .join(' ')
        : '';
    const listed = (s.market?.shortlist ?? []).includes(uid);
    page.mount(
      box,
      `<div class="report"><div class="grade g${overall >= 80 ? 'A' : overall >= 70 ? 'B' : overall >= 60 ? 'C' : overall >= 50 ? 'D' : 'E'}">${esc(p.role)}</div><div><h2>${esc(p.name)}</h2><p class="dim">${esc(member?.[4] ?? s.sides[sideIndex].name)}${member ? ' · ' + esc(member[2]) : ''} ${positions}</p></div><div class="ovr big">${scouted ? overall : '~' + overall}</div></div>
      ${six}
      <div class="stats-row"><div class="stat"><span>Today's rating</span><b>${mood.today}</b></div><div class="stat"><span>Form</span><b>${mood.form}</b>${bar(mood.form)}</div><div class="stat"><span>Morale</span><b>${mood.morale}</b>${bar(mood.morale)}</div><div class="stat"><span>Fitness</span>${ring(cond.fitness, 'Fitness')}</div></div>
      <div class="stats-row"><div class="stat"><span>Value</span><b>${money(valueOf(p))}</b></div><div class="stat"><span>Wage</span><b>${money(wageOf(p))}</b></div><div class="stat"><span>Contract</span><b>${yearsLeft(p)} yr</b></div>${own ? `<div class="stat"><span>Budget</span><b>${money(balance(s, s.sides[0].id))}</b></div>` : ''}</div>
      ${fog ? '<p class="dim">Attributes are shown as ranges because this player has not been scouted yet.</p>' : ''}
      <div class="attr-grid">${attrs}</div>
      <p class="actions">${own ? '' : page.btn('Scout report', () => c.open(reportView(uid)), 'primary')}${own ? '' : page.btn(listed ? 'Take off shortlist' : 'Add to shortlist', () => void c.edit((old) => toggleShortlist(old, uid)))}</p>`,
    );
  },
});

void roleGroup;
