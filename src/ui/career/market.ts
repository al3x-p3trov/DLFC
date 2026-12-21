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

import { askingPrice, balance, dealsDone, marketOf, MAX_DEALS, ovrOf, sell, squadOf, valueOf, wageOf } from '../../game/market';
import { scoutedRating } from '../../game/scouting';
import { deadlineDay, windowGate, windowStatus } from '../../game/world';
import { searchTransfers, sortTransfers, transferOptions, transferPool, type TransferFilters, type TransferSort } from '../../game/transferSearch';
import type { Role } from '../../sim/config';
import { abilityOf } from '../../game/playerAbility';
import { searchFreeAgents, MAX_YEARS, renew, renewalCost, signFree, signingBonus, yearsLeft } from '../../game/contracts';
import { badge, clubColour, esc, face, money, Page, roleGroup } from './kit';
import type { Ctx, View } from './shell';
import { scoutingView, shortlistView } from './scout';
import { playerView } from './player';

const header = (c: Ctx) =>
  `<p class="dim">Budget <b>${money(balance(c.s, c.s.sides[0].id))}</b> · deals ${dealsDone(c.s, c.s.sides[0].id)} of ${MAX_DEALS} this season</p>`;

/** The Market menu. */
export const marketView: View = {
  title: 'Transfers',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `${header(c)}<div class="tiles two">
        ${p.tile('Search', 'Find players at any club in the world', () => c.open(transfersView()))}
        ${p.tile('Shortlist', 'Players you are following', () => c.open(shortlistView))}
        ${p.tile('Contracts', 'Renew players before they run out', () => c.open(contractsView))}
        ${p.tile('Free agents', 'Sign players with no club', () => c.open(freeAgentsView))}
        ${p.tile('Loans', 'Current loans and available players', () => c.open(loansView))}
        ${p.tile('Scouting', 'Assignments and player reports', () => c.open(scoutingView))}
        ${p.tile('Sell', 'Sell players from your squad', () => c.open(sellView))}
      </div>`,
    );
  },
};

/** Ready-made ranges for the search form, as `[value, label]`; a value is `min-max` with either end optional. */
const AGE_RANGES: [string, string][] = [
  ['', 'Any age'],
  ['-18', 'Under 19'],
  ['19-21', '19 to 21'],
  ['22-24', '22 to 24'],
  ['25-27', '25 to 27'],
  ['28-30', '28 to 30'],
  ['31-34', '31 to 34'],
  ['35-', '35 and over'],
];
const RATING_RANGES: [string, string][] = [
  ['', 'Any rating'],
  ['-49', 'Up to 49'],
  ['50-59', '50 to 59'],
  ['60-64', '60 to 64'],
  ['65-69', '65 to 69'],
  ['70-74', '70 to 74'],
  ['75-77', '75 to 77'],
  ['78-80', '78 to 80'],
  ['81-83', '81 to 83'],
  ['84-86', '84 to 86'],
  ['87-', '87 and over'],
];
const VALUE_RANGES: [string, string][] = [
  ['', 'Any value'],
  ['-500', 'Under 500k'],
  ['-1000', 'Under 1m'],
  ['-5000', 'Under 5m'],
  ['-10000', 'Under 10m'],
  ['-25000', 'Under 25m'],
  ['-50000', 'Under 50m'],
  ['-100000', 'Under 100m'],
  ['100000-', '100m and over'],
];
const rangeKey = (lo?: number, hi?: number): string => (lo === undefined && hi === undefined ? '' : (lo ?? '') + '-' + (hi ?? ''));
const parseRange = (key: string): [number | undefined, number | undefined] => {
  const [lo, hi] = key.split('-');
  return [lo ? Number(lo) : undefined, hi ? Number(hi) : undefined];
};

/** Search first, then show a sortable table. The view owns its filters so Back retains the search. */
export function transfersView(): View {
  let query: TransferFilters | undefined;
  let sort: TransferSort = 'value';
  let descending = true;
  let shown = 50;
  let error = '';
  return {
    title: 'Search',
    render(box, c) {
      const p = new Page();
      const f = query ?? {};
      const options = transferOptions(c.s, c.players ?? []);
      const field = (label: string, name: string, value: string | number | undefined, type: 'text' | 'number' = 'number', limits = '') =>
        `<label class="pick"><span>${label}</span><input class="dlg-select" type="${type}" name="${name}" value="${esc(value ?? '')}" ${limits}></label>`;
      const select = (label: string, name: string, choices: [string, string][], value = '') =>
        `<label class="pick"><span>${label}</span><select name="${name}">${choices.map(([key, text]) => `<option value="${esc(key)}"${key === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
      const roleOptions: [string, string][] = [
        ['', 'Any role'],
        ['GK', 'Goalkeepers'],
        ['DEF', 'Defenders'],
        ['MID', 'Midfielders'],
        ['FWD', 'Forwards'],
      ];
      const countryOptions: [string, string][] = [['', 'Any country'], ...options.countries.map((n): [string, string] => [n, n])];
      const divisionOptions: [string, string][] = [['', 'Any league'], ...options.divisions.map((n): [string, string] => [n, n])];
      const form = `<form class="transfer-search"><div class="pick-grid">
        ${field('Name', 'name', f.name, 'text', 'maxlength="80"')}
        ${select('Position', 'role', roleOptions, f.role)}
        ${select('Age', 'age', AGE_RANGES, rangeKey(f.minAge, f.maxAge))}
        ${select('Rating', 'rating', RATING_RANGES, rangeKey(f.minRating, f.maxRating))}
        ${select('Value', 'value', VALUE_RANGES, rangeKey(f.minValue, f.maxValue))}
        ${select('Country', 'country', countryOptions, f.country)}${select('League', 'division', divisionOptions, f.division)}
        <label class="pick"><span>Contract running out</span><input type="checkbox" name="expiring"${f.expiring ? ' checked' : ''}></label>
        <label class="pick"><span>Free agents only</span><input type="checkbox" name="freeOnly"${f.freeOnly ? ' checked' : ''}></label>
      </div><p class="actions"><button type="submit" class="btn primary">Search players</button><button type="reset" class="btn" data-clear>Clear filters</button></p></form>`;
      const results = query ? sortTransfers(searchTransfers(c.s, transferPool(c.s, c.players ?? []), query), sort, descending) : undefined;
      const column = (label: string, key: TransferSort) =>
        p.btn(
          label + (sort === key ? (descending ? ' ↓' : ' ↑') : ''),
          () => {
            descending = sort === key ? !descending : key === 'value';
            sort = key;
            c.refresh();
          },
          'sort-key',
        );
      const table = results
        ? `<p class="dim">${results.length.toLocaleString('en')} matching players</p>
        <div class="sortbar">${column('Name', 'name')}${column('Age', 'age')}${column('Club', 'club')}${column('Value', 'value')}</div>
        <div class="plcs transfer-results">${
          results
            .slice(0, shown)
            .map((r) => {
              const sr = scoutedRating(c.s, r.player);
              const o = sr.estimate;
              const tone = o >= 80 ? 'elite' : o >= 70 ? 'good' : o >= 60 ? 'mid' : 'low';
              return `<div class="plc clickable" ${p.open(() => c.open(playerView(r.player.uid)))}><div class="pc-ovr ${tone}"><b class="${sr.exact ? '' : 'rng'}">${sr.exact ? o : sr.low + '–' + sr.high}</b><span class="role-label role-${roleGroup(r.player.role)}">${esc(r.player.role)}</span></div><div class="pc-main"><div class="pc-name">${face(r.player.uid, 30, clubColour(r.club))} ${esc(r.player.name)}</div><div class="pc-meta"><span>${badge(r.club, 18)} ${esc(r.club)}</span></div><div class="pc-meta"><span>🎂 ${r.age}</span><b>💰 ${money(r.value)}</b></div></div></div>`;
            })
            .join('') || '<p class="dim">No players match these filters.</p>'
        }</div>
        ${
          results.length > shown
            ? p.btn('Show more', () => {
                shown += 50;
                c.refresh();
              })
            : ''
        }`
        : '';
      const win = windowStatus(c.s);
      p.mount(
        box,
        `${header(c)}<p class="${deadlineDay(c.s) ? 'warn' : 'dim'}">${esc(win.label)}.</p>${form}${error ? '<p class="warn">' + esc(error) + '</p>' : ''}${table}`,
      );
      const search = box.querySelector<HTMLFormElement>('.transfer-search')!;
      search.onsubmit = (e) => {
        e.preventDefault();
        const data = new FormData(search);
        const text = (name: string) => String(data.get(name) ?? '').trim() || undefined;
        const [minAge, maxAge] = parseRange(String(data.get('age') ?? ''));
        const [minRating, maxRating] = parseRange(String(data.get('rating') ?? ''));
        const [minValue, maxValue] = parseRange(String(data.get('value') ?? ''));
        const next: TransferFilters = {
          name: text('name'),
          role: text('role') as Role | undefined,
          minAge,
          maxAge,
          minRating,
          maxRating,
          minValue,
          maxValue,
          country: text('country'),
          division: text('division'),
          expiring: data.has('expiring'),
          freeOnly: data.has('freeOnly'),
        };
        error = '';
        query = next;
        shown = 50;
        c.refresh();
      };
      search.onreset = (e) => {
        e.preventDefault();
        query = undefined;
        error = '';
        shown = 50;
        c.refresh();
      };
    },
  };
}

/** Loan deals involving the managed club, kept until the season ends. */
export const loansView: View = {
  title: 'Loans',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const id = s.sides[0].id;
    const names = new Map(s.sides.flatMap(squadOf).map((q) => [q.uid, q.name]));
    const loans = marketOf(s).deals.filter((d) => d.kind === 'loan' && (d.to === id || d.from === id));
    p.mount(
      box,
      `<h3>Current loans</h3>${
        loans.length
          ? '<ul class="rows">' +
            loans
              .map((d) => {
                const other = s.sides.find((side) => side.id === (d.to === id ? d.from : d.to));
                return `<li><span>${esc(names.get(d.uid) ?? 'Player')} · ${d.to === id ? 'From' : 'To'} ${esc(other?.name ?? 'another club')}</span><b>${money(d.fee)}</b></li>`;
              })
              .join('') +
            '</ul>'
          : '<p class="dim">No current loans.</p>'
      }
      <p>${p.btn('Find loan players', () => c.open(transfersView()), 'primary')}</p>`,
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
            `<div ${p.open(() => c.open(playerView(q.uid)))} class="pcard ${roleGroup(q.role)}"><span class="role">${esc(q.role)}</span><b>${esc(q.name)}</b><span class="ovr">${ovrOf(q)}</span><small>${yearsLeft(q)} yr · asking ${money(askingPrice(s, q))}</small>${p.btn(
              'Sell',
              () =>
                void c.deal((old) => {
                  const closed = windowGate(old);
                  return closed ? { ok: false as const, reason: closed } : sell(old, me.id, q.uid, buyer.id);
                }),
            )}</div>`,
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
              `<div ${p.open(() => c.open(playerView(q.uid)))} class="pcard ${roleGroup(q.role)}"><span class="role">${esc(q.role)}</span><b>${esc(q.name)}</b><span class="ovr">${ovrOf(q)}</span><small>${yearsLeft(q)} ${yearsLeft(q) === 1 ? 'season' : 'seasons'} left · wage ${money(wageOf(q))}</small>${p.btn('Renew ' + money(renewalCost(q)), () => void c.deal((old) => renew(old, q.uid)), 'primary')}</div>`,
          )
          .join('') || '<p class="dim">Every contract is long. Check again as seasons pass.</p>'
      }</div>`,
    );
  },
};

let freeName = '';
let freeRole = 'all';
let freeShown = 48;

/** Players without a club, including the league's squad-limit releases. */
export const freeAgentsView: View = {
  title: 'Free agents',
  render(box, c) {
    const p = new Page();
    const pool = searchFreeAgents(c.s, freeName, freeRole);
    p.mount(
      box,
      `${header(c)}<form class="free-search"><label class="pick"><span>Name</span><input class="dlg-select" name="name" value="${esc(freeName)}" maxlength="80"></label><button class="btn" type="submit">Search</button></form>
      ${p.select(
        'Role',
        [
          ['all', 'All positions'],
          ['GK', 'Goalkeepers'],
          ['DEF', 'Defenders'],
          ['MID', 'Midfielders'],
          ['FWD', 'Forwards'],
        ],
        freeRole,
        (role) => {
          freeRole = role;
          freeShown = 48;
          c.refresh();
        },
      )}
      <p class="dim">${pool.length} matching players</p><div class="cards">${
        pool
          .slice(0, freeShown)
          .map(
            (q) =>
              `<div ${p.open(() => c.open(playerView(q.uid)))} class="pcard ${roleGroup(q.role)}"><span class="role">${esc(q.role)}</span><b>${esc(q.name)}</b><span class="ovr">${scoutedRating(c.s, q).exact ? ovrOf(q) : scoutedRating(c.s, q).low + '–' + scoutedRating(c.s, q).high}</span><small>Age ${abilityOf(q).age} · wage ${money(wageOf({ ...q, years: 3 }))}</small>${p.btn('Sign ' + money(signingBonus(q)), () => void c.deal((old) => signFree(old, q.uid)), 'primary')}</div>`,
          )
          .join('') || '<p class="dim">No free agents match this search.</p>'
      }
      </div>${
        pool.length > freeShown
          ? p.btn('Show more', () => {
              freeShown += 48;
              c.refresh();
            })
          : ''
      }`,
    );
    const form = box.querySelector<HTMLFormElement>('.free-search')!;
    form.onsubmit = (e) => {
      e.preventDefault();
      freeName = (form.elements.namedItem('name') as HTMLInputElement).value;
      freeShown = 48;
      c.refresh();
    };
  },
};
