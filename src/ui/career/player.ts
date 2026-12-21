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

import { freeAgents, releasePlayer, signFree, signingBonus, yearsLeft } from '../../game/contracts';
import { addOnPayment, hasReleaseClause, payReleaseClause, releasePrice, sellOnClause, spreadPayment } from '../../game/finance';
import { swapCost, swapPlayers } from '../../game/swap';
import { askingPrice, balance, INSTALMENT_GAP, loanBlock, loanFee, MAX_SQUAD_SIZE, ovrOf, rankIn, squadOf, valueOf, wageOf } from '../../game/market';
import { conditionAt } from '../../game/league';
import { conditionOf } from '../../game/condition';
import { ATTRIBUTE_GROUPS, SIX, bestPositions, cardOf, fogged, moodOf } from '../../game/profile';
import { scoutedPotential, scoutedRating, SCOUT_ERROR, toggleShortlist } from '../../game/scouting';
import { staffOf } from '../../game/market';
import { abilityOf } from '../../game/playerAbility';
import { generatedPlayer } from '../../game/generate';
import { worldCandidate } from '../../game/transferSearch';
import { deadlineDay, negotiate, windowStatus } from '../../game/world';
import { rosterNow } from '../../game/rosterData';
import { bar, clubColour, esc, face, money, Page, ring, roleGroup } from './kit';
import type { View } from './shell';
import { reportView } from './scout';

/** The tone class of an attribute value: low, middling, good, excellent. */
const tone = (v: number): string => (v >= 17 ? 'x4' : v >= 13 ? 'x3' : v >= 8 ? 'x2' : 'x1');

/** Offers the manager can make, as a share of the asking price. */
const OFFER_SHARES = [100, 97, 94, 91, 88, 85, 80];
let offerShare = 100;
let planParts = 1;
let addOn = false;
let sellOn = false;

/** The screen for one player, by uid. */
export const playerView = (uid: string): View => ({
  title: 'Player',
  render(box, c) {
    const s = c.s;
    const sideIndex = s.sides.findIndex((x) => squadOf(x).some((p) => p.uid === uid));
    const pooled = sideIndex < 0 ? freeAgents(s).find((q) => q.uid === uid) : undefined;
    const abroad = sideIndex < 0 && !pooled ? worldCandidate(s, c.players ?? [], uid) : undefined;
    const p = sideIndex >= 0 ? squadOf(s.sides[sideIndex]).find((q) => q.uid === uid) : (pooled ?? abroad?.player);
    if (!p) {
      box.textContent = 'This player is no longer available in your league.';
      return;
    }
    const page = new Page();
    const roster = rosterNow();
    const free = sideIndex < 0 && !abroad;
    const club = abroad ? abroad.club : free ? 'Free agent' : s.sides[sideIndex].name;
    const member = roster?.players.find((m) => m[0] === uid) ?? c.players.find((m) => m[0] === uid) ?? generatedPlayer(uid, club);
    const own = sideIndex === 0;
    const current = scoutedRating(s, p);
    const potential = scoutedPotential(s, p);
    const scouted = current.exact;
    const age = abilityOf(p).age;
    const ratingText = (r: typeof current) => (r.exact ? String(r.estimate) : r.low + '–' + r.high);
    const fog = scouted ? 0 : Math.ceil(SCOUT_ERROR[Math.max(0, Math.min(5, staffOf(s, s.sides[0].id).scout))] / 4);
    const card = member ? cardOf(member, roster?.fc?.[uid]) : undefined;
    const overall = ovrOf(p);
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
            .map((x) => `<span class="tag role-label role-${roleGroup(x.label)}">${esc(x.label)} ${x.rating}</span>`)
            .join(' ')
        : '';
    const listed = (s.market?.shortlist ?? []).includes(uid);
    const window = windowStatus(s);
    const offer = Math.round((askingPrice(s, p) * offerShare) / 100 / 10) * 10;
    const buy =
      page.select(
        'Your offer',
        OFFER_SHARES.map((n): [string, string] => [String(n), n === 100 ? 'Asking price' : n + '% of the asking price']),
        String(offerShare),
        (v) => {
          offerShare = Number(v);
          c.refresh();
        },
      ) +
      page.select(
        'Payment',
        [['1', 'Pay at once'], ...[2, 3].map((n): [string, string] => [String(n), 'In ' + n + ' parts, one every ' + INSTALMENT_GAP + ' fixtures'])],
        String(planParts),
        (v) => {
          planParts = Number(v);
          c.refresh();
        },
      ) +
      (planParts === 1
        ? page.select(
            'Add-on',
            [
              ['0', 'No add-on'],
              ['1', '20% only after 10 appearances'],
            ],
            addOn ? '1' : '0',
            (v) => {
              addOn = v === '1';
              c.refresh();
            },
          )
        : '') +
      (planParts === 1 && !addOn
        ? page.select(
            'Sell-on',
            [
              ['0', 'No sell-on clause'],
              ['1', '8% off, 10% of a later sale to them'],
            ],
            sellOn ? '1' : '0',
            (v) => {
              sellOn = v === '1';
              c.refresh();
            },
          )
        : '') +
      page.btn(
        'Offer ' + money(offer),
        () =>
          void c.deal((old) => {
            const r = negotiate(old, c.players ?? [], uid, Math.round((askingPrice(old, p) * offerShare) / 100 / 10) * 10);
            if (!r.ok) return r;
            return planParts > 1
              ? { ...r, season: spreadPayment(r.season, planParts) }
              : addOn
                ? { ...r, season: addOnPayment(r.season) }
                : sellOn
                  ? { ...r, season: sellOnClause(r.season) }
                  : r;
          }),
        'primary',
        !window.open,
      );
    const loanReason = !own && !free ? loanBlock(s.sides[0], p, sideIndex > 0 ? rankIn(squadOf(s.sides[sideIndex]), uid) : (abroad?.rank ?? 99)) : undefined;
    const full = squadOf(s.sides[0]).length >= MAX_SQUAD_SIZE;
    const loan = page.btn(
      'Loan ' + money(loanFee(p)),
      () => void c.deal((old) => negotiate(old, c.players ?? [], uid, 0, 'loan')),
      '',
      !window.open || !!loanReason,
    );
    const clauseBtn =
      !own && !free && sideIndex > 0 && hasReleaseClause(s, uid)
        ? page.btn('Pay release clause ' + money(releasePrice(s, p)), () => void c.deal((old) => payReleaseClause(old, uid)), '', !window.open)
        : '';
    const swapMenu =
      !own && !free && sideIndex > 0 && !c.preview
        ? page.select(
            'Swap with',
            [
              ['', 'Offer a player in exchange'],
              ...[...s.sides[0].starters, ...s.sides[0].bench].map((q): [string, string] => [
                q.uid,
                q.name +
                  ' · ' +
                  q.role +
                  ' ' +
                  ovrOf(q) +
                  ' · ' +
                  (swapCost(s, uid, q.uid)! > 0 ? 'you add ' + money(swapCost(s, uid, q.uid)!) : 'you receive ' + money(-swapCost(s, uid, q.uid)!)),
              ]),
            ],
            '',
            (v) => {
              if (v) void c.deal((old) => swapPlayers(old, uid, v));
            },
          )
        : '';
    page.mount(
      box,
      `<div class="report">${face(p.uid, 64, clubColour(club))}<div class="grade position-badge role-${roleGroup(p.role)}">${esc(p.role)}</div><div><h2>${esc(p.name)}</h2><p class="dim">${esc(free ? 'Free agent' : (member?.[4] ?? club))}${member ? ' · ' + esc(member[2]) : ''} ${positions}</p></div><div class="ovr big">${ratingText(current)}</div></div>
      <div class="stats-row"><div class="stat"><span>Age</span><b>${age}</b></div><div class="stat"><span>Current ability</span><b>${ratingText(current)}</b></div><div class="stat"><span>Potential ability</span><b>${ratingText(potential)}</b></div></div>
      ${six}
      <div class="stats-row"><div class="stat"><span>Today's rating</span><b>${scouted ? mood.today : fogged(mood.today, Math.max(1, current.high - current.low), 99).low + '–' + fogged(mood.today, Math.max(1, current.high - current.low), 99).high}</b></div><div class="stat"><span>Form</span><b>${mood.form}</b>${bar(mood.form)}</div><div class="stat"><span>Morale</span><b>${mood.morale}</b>${bar(mood.morale)}</div><div class="stat"><span>Fitness</span>${ring(cond.fitness, 'Fitness')}</div></div>
      <div class="stats-row"><div class="stat"><span>Value</span><b>${money(valueOf(p))}</b></div><div class="stat"><span>Wage</span><b>${money(wageOf(free ? { ...p, years: 3 } : p))} a week</b></div><div class="stat"><span>Contract</span><b>${free ? 'Free agent' : yearsLeft(p) + ' yr'}</b></div>${own ? `<div class="stat"><span>Budget</span><b>${money(balance(s, s.sides[0].id))}</b></div>` : ''}</div>
      ${own || free ? '' : `<p class="${deadlineDay(s) ? 'warn' : 'dim'}">${esc(window.label)}.</p>`}
      ${!own && !free && loanReason ? '<p class="dim">Loan: ' + esc(loanReason) + '</p>' : ''}${!own && full ? '<p class="warn">Your squad is full (' + MAX_SQUAD_SIZE + '). Release or sell a player before you sign anyone.</p>' : ''}
      ${fog ? '<p class="dim">Attributes are shown as ranges because this player has not been scouted yet.</p>' : ''}
      <div class="attr-grid">${attrs}</div>
      <p class="actions">${free ? page.btn('Sign ' + money(signingBonus(p)), () => void c.deal((old) => signFree(old, uid)), 'primary') : own ? (c.preview ? '' : page.btn('Release player', () => void (confirm('Release ' + p.name + '? He leaves for nothing and becomes a free agent.') && c.deal((old) => releasePlayer(old, uid))))) : buy + loan + clauseBtn + swapMenu + page.btn('Scout report', () => c.open(reportView(uid))) + page.btn(listed ? 'Take off shortlist' : 'Add to shortlist', () => void c.edit((old) => toggleShortlist(old, uid)))}</p>`,
    );
  },
});
