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
 * Market screens: the Market menu, Transfers (buy or loan, as player cards with a position
 * filter), Sell, Contracts (renewals) and Free agents.
 */

import { askingPrice, balance, bid, dealsDone, loanFee, MAX_DEALS, sell, squadOf, valueOf, wageOf } from '../../game/market';
import { scoutedRating } from '../../game/scouting';
import { freeAgents, MAX_YEARS, renew, renewalCost, signFree, signingBonus, yearsLeft } from '../../game/contracts';
import { esc, money, Page, roleGroup } from './kit';
import type { Ctx, View } from './shell';
import { scoutingView } from './scout';
import { playerView } from './player';

/** Position filter chosen on the Transfers screen. */
let filter = 'all';

const matches = (role: string) => filter === 'all' || roleGroup(role) === filter;

const header = (c: Ctx) =>
  `<p class="dim">Budget <b>${money(balance(c.s, c.s.sides[0].id))}</b> · deals ${dealsDone(c.s, c.s.sides[0].id)} of ${MAX_DEALS} this season</p>`;

/** The Market menu. */
export const marketView: View = {
  title: 'Market',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `${header(c)}<div class="tiles two">
        ${p.tile('Transfers', 'Buy or loan players from rival clubs', () => c.open(transfersView))}
        ${p.tile('Scouting', 'Shortlist, assignments and player reports', () => c.open(scoutingView))}
        ${p.tile('Sell', 'Sell players from your squad', () => c.open(sellView))}
        ${p.tile('Contracts', 'Renew players before they run out', () => c.open(contractsView))}
        ${p.tile('Free agents', 'Sign players with no club', () => c.open(freeAgentsView))}
      </div>`,
    );
  },
};

/** The best players at the other clubs, with buy and loan buttons. */
export const transfersView: View = {
  title: 'Transfers',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const targets = s.sides
      .slice(1)
      .flatMap((x) => squadOf(x).map((q) => ({ q, from: x.name })))
      .filter(({ q }) => matches(q.role))
      .sort((a, b) => valueOf(b.q) - valueOf(a.q))
      .slice(0, 12);
    const cards = targets
      .map(({ q, from }) => {
        const r = scoutedRating(s, q);
        const rating = r.exact ? String(r.estimate) : r.low + '–' + r.high;
        return `<div ${p.open(() => c.open(playerView(q.uid)))} class="pcard ${roleGroup(q.role)}"><span class="role">${esc(q.role)}</span><b>${esc(q.name)}</b><span class="ovr">${rating}</span><small>${esc(from)} · value ${money(valueOf(q))} · wage ${money(wageOf(q))}</small>
        <div class="row">${p.btn('Buy ' + money(askingPrice(s, q)), () => void c.deal((old) => bid(old, me.id, q.uid, askingPrice(old, q))), 'primary')}${p.btn('Loan ' + money(loanFee(q)), () => void c.deal((old) => bid(old, me.id, q.uid, 0, 'loan')))}</div></div>`;
      })
      .join('');
    p.mount(
      box,
      `${header(c)}${p.select(
        'Position',
        [
          ['all', 'All positions'],
          ['gk', 'Goalkeepers'],
          ['def', 'Defenders'],
          ['mid', 'Midfielders'],
          ['att', 'Attackers'],
        ],
        filter,
        (v) => {
          filter = v;
          c.refresh();
        },
      )}<div class="cards">${cards || '<p class="dim">Nobody matches.</p>'}</div>`,
    );
  },
};

/** Your own players, cheapest first, each with a sell button. */
export const sellView: View = {
  title: 'Sell',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const buyer = s.sides[1];
    p.mount(
      box,
      `${header(c)}<p class="dim">Offers come from ${esc(buyer.name)}.</p><div class="cards">${[...squadOf(me)]
        .sort((a, b) => valueOf(a) - valueOf(b))
        .slice(0, 12)
        .map(
          (q) =>
            `<div ${p.open(() => c.open(playerView(q.uid)))} class="pcard ${roleGroup(q.role)}"><span class="role">${esc(q.role)}</span><b>${esc(q.name)}</b><span class="ovr">${q.ovr ?? 50}</span><small>${yearsLeft(q)} yr · asking ${money(askingPrice(s, q))}</small>${p.btn('Sell', () => void c.deal((old) => sell(old, me.id, q.uid, buyer.id)))}</div>`,
        )
        .join('')}</div>`,
    );
  },
};

/** Players whose contracts are about to run out. */
export const contractsView: View = {
  title: 'Contracts',
  render(box, c) {
    const p = new Page();
    const rows = [...squadOf(c.s.sides[0])]
      .filter((q) => yearsLeft(q) < MAX_YEARS)
      .sort((a, b) => yearsLeft(a) - yearsLeft(b) || valueOf(b) - valueOf(a))
      .slice(0, 12);
    p.mount(
      box,
      `${header(c)}<div class="cards">${
        rows
          .map(
            (q) =>
              `<div ${p.open(() => c.open(playerView(q.uid)))} class="pcard ${roleGroup(q.role)}"><span class="role">${esc(q.role)}</span><b>${esc(q.name)}</b><span class="ovr">${q.ovr ?? 50}</span><small>${yearsLeft(q)} ${yearsLeft(q) === 1 ? 'season' : 'seasons'} left · wage ${money(wageOf(q))}</small>${p.btn('Renew ' + money(renewalCost(q)), () => void c.deal((old) => renew(old, q.uid)), 'primary')}</div>`,
          )
          .join('') || '<p class="dim">Every contract is long. Check again as seasons pass.</p>'
      }</div>`,
    );
  },
};

/** Players without a club. */
export const freeAgentsView: View = {
  title: 'Free agents',
  render(box, c) {
    const p = new Page();
    const pool = freeAgents(c.s);
    p.mount(
      box,
      `${header(c)}<div class="cards">${
        pool
          .map(
            (q) =>
              `<div ${p.open(() => c.open(playerView(q.uid)))} class="pcard ${roleGroup(q.role)}"><span class="role">${esc(q.role)}</span><b>${esc(q.name)}</b><span class="ovr">${q.ovr ?? 50}</span><small>wage ${money(wageOf(q))}</small>${p.btn('Sign ' + money(signingBonus(q)), () => void c.deal((old) => signFree(old, q.uid)), 'primary')}</div>`,
          )
          .join('') || '<p class="dim">No free agents right now. Players appear when contracts expire.</p>'
      }</div>`,
    );
  },
};
