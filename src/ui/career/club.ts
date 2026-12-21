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
 * Club screens: the Club menu, Finances, Academy, Stadium, Staff, Inbox and Team management with
 * its Squad, Tactics and Set pieces screens. Each reads the season through the same game
 * functions the old text panel used and changes it through the shell's `edit` and `deal`.
 */

import {
  conditionAt,
  formationChoices,
  lineupIssues,
  pickBestXI,
  setFormation,
  setSlot,
  setTaker,
  youthOf,
  TAKER_KINDS,
  type TakerKind,
} from '../../game/league';
import { FORMATIONS } from '../../sim/config';
import {
  balance,
  BANK_INTEREST,
  FACILITIES,
  GROUND_PLOTS,
  groundsOf,
  type FacilityKind,
  debtOf,
  type BidResult,
  fixtureNet,
  loanFee,
  MAX_SQUAD_SIZE,
  MAX_STAFF_LEVEL,
  marketOf,
  squadOf,
  ovrOf,
  staffOf,
  stadiumWork,
  upgradeCost,
  upgradeStaff,
  wageBill,
  wageOf,
  STAFF_LABELS,
  STAFF_ROLES,
  BUILD_MATCHDAYS,
  EXTENSION_INCOME,
  EXTENSION_SEATS,
  seatsOf,
  STAND_SECTIONS,
  STAND_SEATS,
  standsOf,
  MAX_STAND_LEVEL,
  type StandSection,
  type StaffRole,
} from '../../game/market';
import { ledgerGroups, ledgerOf, ledgerTotals, openingBalance } from '../../game/ledger';

const STAND_NAMES: Record<StandSection, string> = { main: 'Main stand', north: 'North end', south: 'South end', east: 'East stand' };
import { inbox } from '../../game/inbox';
import { matchdayAt } from '../../game/fixtures';
import { stadiumNameOf, ticketPriceOf } from '../../game/clubInfo';
import { youthRating } from '../../game/regions';
import { SCOUT_ERROR } from '../../game/scouting';
import { activeBands, ageLabel, BANDS, GRADUATE_AGE, MIN_PROMOTE_AGE, trainingBonus, youthOvr } from '../../game/youth';
import { intakeReport, loanYouth, promoteFirst, promoteTeam, setMentor, teamsOf, youthLeague } from '../../game/academyActions';
import { yearsLeft } from '../../game/contracts';
import { conditionOf, MENTALITIES, missingCover } from '../../game/condition';
import { releasePlayer } from '../../game/contracts';
import { challengesOf, fanMood, groupsOf, happinessOf, leadersOf, moodWord, setInstruction, setTalk } from '../../game/clubLife';
import { INSTRUCTION_NAMES, INSTRUCTIONS, TALK_NAMES, TALKS, type Instruction } from '../../game/orders';
import { build, groundsRate } from '../../game/grounds';
import { borrow, creditLeft, fairPlay, forecast, repay } from '../../game/finance';
import {
  deleteLineup,
  lineupsOf,
  loadLineup,
  rankMismatches,
  rankOfPlayer,
  RANK_NAMES,
  saveLineup,
  setCaptain,
  setRank,
  SQUAD_RANKS,
  type SquadRank,
} from '../../game/lineups';
import { bar, clubColour, esc, face, money, pips, ring, roleGroup, Page } from './kit';
import { facilityIcon, groundsSvg, stadiumSvg, tacticsSvg, trophyShelfSvg } from './scene';
import {
  ADVERT_COST,
  advertise,
  advertOf,
  applicants,
  applicantsDue,
  headsOf,
  hire,
  JOB_TITLES,
  MAX_APPLICANTS,
  PEOPLE_ROLES,
  sack,
  severance,
  type PeopleRole,
} from '../../game/staffing';
import type { View } from './shell';
import { trainingView } from './training';
import { lineupView } from './lineup';
import { boardView } from './board';
import { playerView } from './player';

void loanFee;

/** What each department does, shown on its card. */
const EFFECTS: Record<StaffRole, string> = {
  physio: 'Fewer and shorter injuries.',
  coach: 'Players recover fitness faster.',
  academy: 'Better youth intake each summer.',
  stadium: 'More tickets sold every fixture once built.',
  scout: 'Narrower guesses about rivals and youth.',
  assistant: 'Young players grow faster in the summer.',
  training: 'Graduating youngsters get a potential bonus.',
};

/** The Club menu. */
export const clubView: View = {
  title: 'My club',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `<div class="tiles three">
        ${p.tile('Finances', 'Budget, wages, income and deals', () => c.open(financesView))}
        ${p.tile('Stadium', 'Capacity and building work', () => c.open(stadiumView))}
        ${p.tile('Grounds', 'Shop, hotel and more on a grid', () => c.open(groundsView))}
        ${p.tile('Staff', 'Departments and upgrades', () => c.open(staffView))}
        ${p.tile('Board', 'Goals, confidence and the press', () => c.open(boardView))}
        ${p.tile('Inbox', 'News about your club', () => c.open(inboxView))}
        ${p.tile('Trophy room', 'Honours and challenges', () => c.open(trophyView))}
      </div>`,
    );
  },
};

/** Training and academy share their own development menu. */
export const developmentView: View = {
  title: 'Player development',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `<div class="tiles two">
        ${p.tile('Training', 'Schedule, programmes, retraining', () => c.open(trainingView))}
        ${p.tile('Academy', 'Age-group teams, U9 to U21', () => c.open(academyView))}
      </div>`,
    );
  },
};

/** The money hub: balance, income per fixture and the three ledger screens. */
export const financesView: View = {
  title: 'Finances',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const staff = staffOf(s, me.id);
    const bill = wageBill(me, staff);
    const perMatch = fixtureNet(me, staff, 0, 0);
    const totals = ledgerTotals(ledgerOf(s));
    p.mount(
      box,
      `<div class="stats-row">
        <div class="stat"><span>Budget</span><b>${money(balance(s, me.id))}</b></div>
        <div class="stat"><span>Wage bill</span><b>${money(bill)}</b></div>
        <div class="stat"><span>Gate and sponsors per fixture</span><b>${money(perMatch)}</b></div>
        <div class="stat"><span>Win bonus</span><b>${money(fixtureNet(me, staff, 1, 0) - perMatch)}</b></div>
      </div>
      <p class="dim">Gate and sponsors are paid net of wages: the wage bill is already covered in each fixture's income.</p>
      <div class="tiles three">
        ${p.tile('Income', money(totals.income) + ' this season', () => c.open(incomeView))}
        ${p.tile('Expenditure', money(totals.spent) + ' this season', () => c.open(expenditureView))}
        ${p.tile('Ledger', 'Every movement of money', () => c.open(ledgerView))}
        ${p.tile('Bank and forecast', debtOf(s) ? 'You owe ' + money(debtOf(s)) : 'Loans, forecast, fair play', () => c.open(bankView))}
      </div>`,
    );
  },
};

/** Leaders, age groups, the fans' mood and how happy each player is. */
export const dressingRoomView: View = {
  title: 'Dressing room',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const mood = fanMood(s);
    const leaders = leadersOf(s);
    const groups = groupsOf(s);
    const unhappy = squadOf(s.sides[0])
      .map((q) => ({ q, h: happinessOf(s, q) }))
      .filter((x) => x.h < 40)
      .sort((a, b) => a.h - b.h);
    p.mount(
      box,
      `<div class="stats-row"><div class="stat"><span>Fans</span><b>${moodWord(mood)} (${mood})</b></div><div class="stat"><span>Unhappy players</span><b>${unhappy.length}</b></div></div>
      <h3>Leaders</h3><ul class="rows">${leaders.map((q, i) => `<li><span>${esc(q.name)}</span><span class="dim">${i === 0 && s.captain === q.uid ? 'Captain' : 'Leader'}</span><b>${ovrOf(q)}</b></li>`).join('')}</ul>
      ${groups
        .map((g) => {
          const avg = g.players.length ? Math.round(g.players.reduce((a, q) => a + happinessOf(s, q), 0) / g.players.length) : 0;
          return `<h3>${esc(g.name)}</h3><p class="dim">${g.players.length} players, ${g.players.length ? 'mood ' + moodWord(avg).toLowerCase() : 'none'}.</p>`;
        })
        .join('')}
      <h3>Not happy</h3>${
        unhappy.length
          ? `<ul class="rows">${unhappy
              .slice(0, 8)
              .map(
                (x) =>
                  `<li><span>${esc(x.q.name)}</span><span class="dim">${esc(RANK_NAMES[rankOfPlayer(s, x.q.uid)])}</span><b class="neg">${moodWord(x.h)}</b></li>`,
              )
              .join('')}</ul><p class="dim">Players want game time that fits their rank. Change a rank or play them more.</p>`
          : '<p class="dim">Everyone is content.</p>'
      }
      <h3>Team talk before the next match</h3><div class="seg">${TALKS.map(
        (k) =>
          `<span class="${s.talk === k ? 'on' : ''}">${p.btn(
            TALK_NAMES[k],
            () => {
              const r = setTalk(s, s.talk === k ? undefined : k);
              if (r.ok) void c.edit(() => r.season);
            },
            s.talk === k ? 'primary' : '',
          )}</span>`,
      ).join('')}</div>
      <p class="dim">A talk lasts for one match. Praise saves energy, demanding more adds pace but tires the team sooner.</p>`,
    );
  },
};

/** Past seasons and challenge goals. */
export const trophyView: View = {
  title: 'Trophy room',
  render(box, c) {
    const p = new Page();
    const honours = c.s.honours ?? [];
    const titles = honours.filter((h) => h.finish === 0).length;
    p.mount(
      box,
      `<div class="stats-row"><div class="stat"><span>Seasons</span><b>${honours.length}</b></div><div class="stat"><span>League titles</span><b>${titles}</b></div></div>
      ${trophyShelfSvg(honours)}
      <div class="goals">${challengesOf(c.s)
        .map(
          (x) =>
            `<div class="goal${x.done ? ' done' : ''}" title="${esc(x.detail)}"><span class="medal">${x.done ? '🏅' : '🔒'}</span><b>${esc(x.name)}</b></div>`,
        )
        .join('')}</div>`,
    );
  },
};

/** The club grounds on a grid: tap a free plot to build, see what each facility earns. */
let pickedKind: FacilityKind = 'shop';
export const groundsView: View = {
  title: 'Grounds',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const built = new Map(groundsOf(s).map((g) => [g.plot, g.kind]));
    const site = groundsSvg(built, clubColour(s.sides[0].name), c.preview ? null : (plot) => p.open(() => void c.deal((old) => build(old, plot, pickedKind))));
    p.mount(
      box,
      `<div class="stats-row"><div class="stat"><span>Budget</span><b>${money(balance(s, s.sides[0].id))}</b></div><div class="stat"><span>Grounds income</span><b>${money(groundsRate(s))} a fixture</b></div><div class="stat"><span>Plots used</span><b>${built.size} of ${GROUND_PLOTS}</b></div></div>
      <div class="palette">${(Object.keys(FACILITIES) as FacilityKind[])
        .map(
          (k) =>
            `<button class="chip${k === pickedKind ? ' on' : ''}" ${p.open(() => {
              pickedKind = k;
              c.refresh();
            })} aria-pressed="${k === pickedKind}" title="${esc(FACILITIES[k].income ? '+' + FACILITIES[k].income + 'k a fixture' : '+1 training level')}">${facilityIcon(k)}<span>${esc(FACILITIES[k].name)}</span><small>${money(FACILITIES[k].cost)}</small></button>`,
        )
        .join('')}</div>
      ${site}
      <p class="dim">Tap a dashed plot to build the chosen facility.</p>`,
    );
  },
};

/** Bank loan, end-of-season forecast and fair play. */
export const bankView: View = {
  title: 'Bank and forecast',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const debt = debtOf(s);
    const f = forecast(s);
    const fp = fairPlay(s);
    const act = (r: BidResult) => (r.ok ? void c.edit(() => r.season) : c.note(r.reason));
    const steps = [5000, 10000, 25000].filter((n) => n <= creditLeft(s));
    p.mount(
      box,
      `<div class="stats-row">
        <div class="stat"><span>Budget now</span><b>${money(f.now)}</b></div>
        <div class="stat"><span>Forecast at season end</span><b>${money(f.end)}</b></div>
        <div class="stat"><span>You owe the bank</span><b>${money(debt)}</b></div>
        <div class="stat"><span>Bank will lend</span><b>${money(creditLeft(s))}</b></div>
      </div>
      <p class="dim">The forecast assumes a draw in each of your ${f.left} remaining fixtures. The bank adds ${Math.round(BANK_INTEREST * 100)}% interest to what you owe every summer.</p>
      <h3>Borrow</h3><p>${steps.map((n) => p.btn('Borrow ' + money(n), () => act(borrow(s, n)))).join('') || '<span class="dim">The bank will not lend you more.</span>'}</p>
      <h3>Repay</h3><p>${
        debt
          ? [5000, 10000, debt]
              .filter((n, i, a) => n <= debt && a.indexOf(n) === i)
              .map((n) => p.btn('Repay ' + money(n), () => act(repay(s, n))))
              .join('')
          : '<span class="dim">You owe nothing.</span>'
      }</p>
      <h3>Fair play</h3>
      <p class="${fp.verdict === 'fine' ? '' : 'warn'}">Your wage bill is ${fp.ratio.toFixed(1)} times the league average: ${fp.verdict === 'fine' ? 'within the limit.' : fp.verdict === 'high' ? 'high. The board is watching.' : 'excessive. Expect trouble from the board.'}</p>`,
    );
  },
};

const matchLabel = (round: number, clubs: number): string => (round ? 'Matchday ' + matchdayAt(round - 1, clubs) : 'Pre-season');

/** Income or expenditure: totals per category, with the items behind each. */
const groupsView = (income: boolean): View => ({
  title: income ? 'Income' : 'Expenditure',
  render(box, c) {
    const p = new Page();
    const entries = ledgerOf(c.s);
    const groups = ledgerGroups(entries, income);
    const total = groups.reduce((a, g) => a + g.total, 0);
    p.mount(
      box,
      `<div class="stats-row"><div class="stat"><span>Total ${income ? 'income' : 'expenditure'}</span><b>${money(total)}</b></div><div class="stat"><span>Categories</span><b>${groups.length}</b></div></div>
      ${
        groups.length
          ? groups
              .map(
                (g) =>
                  `<h3>${esc(g.category)} <span class="${income ? 'pos' : 'neg'}">${money(g.total)}</span></h3><ul class="rows">${g.items
                    .slice(-30)
                    .reverse()
                    .map(
                      (e) =>
                        `<li><span>${esc(e.label)}</span><span class="dim">${esc(matchLabel(e.round, c.s.sides.length))}</span><b class="${income ? 'pos' : 'neg'}">${money(Math.abs(e.amount))}</b></li>`,
                    )
                    .join('')}</ul>`,
              )
              .join('')
          : `<p class="dim">${income ? 'No income yet. Play a fixture to earn gate money and sponsors.' : 'Nothing spent yet.'}</p>`
      }`,
    );
  },
});
export const incomeView = groupsView(true);
export const expenditureView = groupsView(false);

/** Every movement of money, newest first, with the running budget. */
export const ledgerView: View = {
  title: 'Ledger',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const entries = ledgerOf(s);
    let run = openingBalance(s);
    const rows = entries.map((e) => ({ e, after: (run += e.amount) }));
    p.mount(
      box,
      `<p class="dim">Season opened with ${money(openingBalance(s))}. Budget now ${money(balance(s, s.sides[0].id))}.</p>
      ${
        rows.length
          ? `<ul class="rows">${rows
              .slice(-80)
              .reverse()
              .map(
                ({ e, after }) =>
                  `<li><span>${esc(e.label)}</span><span class="dim">${esc(e.category)} · ${esc(matchLabel(e.round, s.sides.length))}</span><b class="${e.amount < 0 ? 'neg' : 'pos'}">${e.amount < 0 ? '-' : '+'}${money(Math.abs(e.amount))}</b><span class="dim">${money(after)}</span></li>`,
              )
              .join('')}</ul>`
          : '<p class="dim">No money has moved yet.</p>'
      }`,
    );
  },
};

/** The academy: one box per age-group team the club runs. Tap a box to open that team. */
export const academyView: View = {
  title: 'Academy',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const staff = staffOf(s, me.id);
    const teams = teamsOf(s);
    const ladder = youthOf(s);
    const boxes = activeBands(teams)
      .reverse()
      .map((band) => {
        const kids = ladder.filter((y) => y.band === band);
        const mean = kids.length ? Math.round(kids.reduce((a, y) => a + youthOvr(y, staff.training), 0) / kids.length) : 0;
        return p.tile(ageLabel(band), kids.length + ' players' + (kids.length ? ' · average ' + mean : ''), () => c.open(academyTeamView(band)));
      });
    p.mount(
      box,
      `<div class="stats-row"><div class="stat"><span>Regional youth rating</span><b>${youthRating(me.id)} of 5</b></div><div class="stat"><span>Academy level</span><b>${staff.academy} of ${MAX_STAFF_LEVEL}</b></div><div class="stat"><span>Age groups</span><b>${teams} of ${BANDS}</b></div><div class="stat"><span>Players</span><b>${ladder.length}</b></div></div>
      ${
        teams
          ? `<p class="dim">Players move up automatically when they outgrow an age group and join the first team at ${GRADUATE_AGE}. You can promote anyone sooner; the U19s, the U21s and the first team need a player of at least ${MIN_PROMOTE_AGE}.</p><div class="tiles hub-grid">${boxes.join('')}</div>`
          : '<p>Your club has no academy. A better academy level opens age groups; the biggest clubs start with several.</p>'
      }
      ${teams ? `<p class="dim">Next summer's intake: ${intakeReport(s).size} children${intakeReport(s).error ? ', potential known to within ' + intakeReport(s).error + ' points (a better scout narrows it)' : ', potential known exactly'}.</p>` : ''}
      ${c.preview || !teams ? '' : '<p>' + p.btn('Youth leagues', () => c.open(youthLeagueView)) + '</p>'}
      ${c.preview ? '' : '<p>' + p.btn(teams < BANDS ? 'Upgrade the academy' : 'Academy staff', () => c.open(staffView)) + '</p>'}`,
    );
  },
};

/** Mini league tables for each age-group team. */
const youthLeagueView: View = {
  title: 'Youth leagues',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      activeBands(teamsOf(c.s))
        .reverse()
        .map(
          (band) =>
            `<h3>${ageLabel(band)}</h3><ul class="rows">${youthLeague(c.s, band)
              .map((r, i) => `<li class="${r.mine ? 'me' : ''}"><span>${i + 1}. ${esc(r.name)}</span><b>${r.pts} pts</b></li>`)
              .join('')}</ul>`,
        )
        .join('') || '<p class="dim">No age groups yet.</p>',
    );
  },
};

/** One age-group team: its players, with promotions. */
const academyTeamView = (band: number): View => ({
  title: ageLabel(band),
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const staff = staffOf(s, s.sides[0].id);
    const range = SCOUT_ERROR[Math.max(0, Math.min(5, staff.scout))];
    const kids = youthOf(s)
      .filter((y) => y.band === band)
      .sort((a, b) => youthOvr(b, staff.training) - youthOvr(a, staff.training) || a.name.localeCompare(b.name));
    const top = band >= BANDS - 1;
    const veterans = squadOf(s.sides[0])
      .filter((q) => (q.age ?? 25) >= 27)
      .sort((a, b) => ovrOf(b) - ovrOf(a));
    const card = (y: (typeof kids)[number]) => {
      const high = Math.min(99, y.potential + trainingBonus(staff.training));
      const pot = range ? Math.max(1, high - range) + '–' + (high + range) : String(high);
      const actions = c.preview
        ? ''
        : `<div class="row">${top ? '' : p.btn('To ' + ageLabel(band + 1), () => void c.deal((old) => promoteTeam(old, y.uid)))}${p.btn('First team', () => void c.deal((old) => promoteFirst(old, y.uid)), 'primary')}</div>
          <div class="row">${y.loan ? '<span class="tag">On loan</span>' : p.btn('Loan out', () => void c.deal((old) => loanYouth(old, y.uid)))}</div>
          ${p.select(
            'Mentor for ' + y.name,
            [['', 'No mentor'], ...veterans.map((q): [string, string] => [q.uid, q.name])],
            y.mentor ?? '',
            (v) => void c.deal((old) => setMentor(old, y.uid, v || undefined)),
          )}`;
      return `<div class="pcard ${roleGroup(y.role)}"><span class="role">${esc(y.role)} · age ${y.age}</span><b>${esc(y.name)}</b><span class="ovr">${youthOvr(y, staff.training)}</span><small>Potential ${pot}</small>${actions}</div>`;
    };
    p.mount(
      box,
      `<p class="dim">${kids.length} players in the ${ageLabel(band)}.</p><div class="cards">${kids.map(card).join('') || '<p class="dim">Nobody here.</p>'}</div>`,
    );
  },
});

/** Stadium: the four stands, the extension in each, and ticket income per match and per season. */
let pickedStand: StandSection = 'main';
export const stadiumView: View = {
  title: 'Stadium',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const level = staffOf(s, me.id).stadium;
    const building = stadiumWork(s, me.id);
    const stands = standsOf(s, me.id);
    const planned = standsOf(s, me.id, true);
    const perMatch = (level - 1) * EXTENSION_INCOME;
    const next = level < MAX_STAFF_LEVEL ? upgradeCost(level + 1) : 0;
    const standCard = (k: StandSection) => {
      const built = stands[k];
      const queued = planned[k] - built;
      const full = planned[k] >= MAX_STAND_LEVEL;
      const action = c.preview
        ? ''
        : building
          ? p.btn('Building…', () => {}, '', true)
          : level >= MAX_STAFF_LEVEL
            ? p.btn('Fully built', () => {}, '', true)
            : p.btn(full ? 'Stand complete' : 'Extend ' + money(next), () => void c.deal((old) => upgradeStaff(old, me.id, 'stadium', k)), 'primary', full);
      return `<div class="card dept"><h4>${esc(STAND_NAMES[k])}</h4>${pips(built, MAX_STAND_LEVEL)}<p><b>${(STAND_SEATS + EXTENSION_SEATS * built).toLocaleString('en')}</b> <span class="dim">seats${queued ? ' · +' + EXTENSION_SEATS.toLocaleString('en') + ' when finished' : ''}</span></p>${action}</div>`;
    };
    const view = Object.fromEntries(STAND_SECTIONS.map((k) => [k, { built: stands[k], planned: planned[k] }])) as Record<
      StandSection,
      { built: number; planned: number }
    >;
    const picture = stadiumSvg(view, clubColour(me.name), pickedStand, stadiumNameOf(me), (k) =>
      p.open(() => {
        pickedStand = k;
        c.refresh();
      }),
    );
    p.mount(
      box,
      `<h3>${esc(stadiumNameOf(me))}</h3>
      ${picture}
      <div class="stats-row">
        <div class="stat"><span>Capacity</span><b>${seatsOf(stands).toLocaleString('en')}</b></div>
        <div class="stat"><span>Extra per match</span><b>${money(perMatch)}</b></div>
        <div class="stat"><span>Ticket</span><b>${ticketPriceOf(me)}</b></div>
      </div>
      ${building ? `${bar(((BUILD_MATCHDAYS - building) / BUILD_MATCHDAYS) * 100, 'build')}<p class="dim">🏗️ ${building} matchday${building === 1 ? '' : 's'} left</p>` : ''}
      <p class="dim">Tap a stand to select it.</p>
      <div class="cards">${standCard(pickedStand)}</div>`,
    );
  },
};

/** One card per department with its level, effect and the upgrade. */
export const staffView: View = {
  title: 'Staff',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const staff = staffOf(s, me.id);
    p.mount(
      box,
      `<p class="dim">Budget ${money(balance(s, me.id))}. Upgrades cost money now and pay back over seasons.</p><div class="cards">${STAFF_ROLES.map((role) => {
        const level = staff[role];
        const building = role === 'stadium' ? stadiumWork(s, me.id) : 0;
        const action = building
          ? p.btn('Building: ' + building + ' left', () => {}, '', true)
          : level >= MAX_STAFF_LEVEL
            ? p.btn('Top level', () => {}, '', true)
            : p.btn('Upgrade ' + money(upgradeCost(level + 1)), () => void c.deal((old) => upgradeStaff(old, me.id, role)), 'primary');
        const people = (PEOPLE_ROLES as readonly string[]).includes(role);
        const head = headsOf(s)[role];
        if (people)
          return `<div class="card dept"><h4>${esc(JOB_TITLES[role as PeopleRole])}</h4><p><b>${esc(head?.name ?? 'Interim head')}</b> <span class="dim">${head ? 'ability ' + head.ability : 'club appointee'}</span></p>${pips(level, MAX_STAFF_LEVEL)}<p class="dim">${esc(EFFECTS[role])}</p>${p.btn('Open the job', () => c.open(hireView(role as PeopleRole)), 'primary')}</div>`;
        return `<div class="card dept"><h4>${esc(STAFF_LABELS[role])}</h4>${pips(level, MAX_STAFF_LEVEL)}<p class="dim">${esc(EFFECTS[role])}</p>${action}</div>`;
      }).join('')}</div>`,
    );
  },
};

/** One people department: the current head, the advertisement, the applicants so far and sacking. */
export const hireView = (role: PeopleRole): View => ({
  title: JOB_TITLES[role],
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const level = staffOf(s, me.id)[role];
    const head = headsOf(s)[role];
    const advertised = advertOf(s, role);
    const due = applicantsDue(s, role);
    const list = applicants(s, role);
    const people = list
      .map((x) => {
        const better = x.level > level;
        return `<div class="pcard mid"><span class="role">APPLICANT</span><b>${esc(x.name)}</b><span class="ovr">${x.ability}</span><small>Gives level ${x.level} ${better ? '(+' + (x.level - level) + ')' : '(no gain)'}</small>${pips(x.level, MAX_STAFF_LEVEL)}${p.btn('Hire ' + money(x.fee), () => void c.deal((old) => hire(old, me.id, x.id)), better ? 'primary' : '', !better || c.preview)}</div>`;
      })
      .join('');
    const open = !head;
    p.mount(
      box,
      `<p class="dim">Budget ${money(balance(s, me.id))}. A new head only helps if the level is higher than now (level ${level}).</p>
      <div class="card dept"><h4>${esc(JOB_TITLES[role])}</h4>
        <p><b>${esc(head?.name ?? (open ? 'Interim head' : ''))}</b> <span class="dim">${head ? 'ability ' + head.ability : 'club appointee'}</span></p>${pips(level, MAX_STAFF_LEVEL)}
        <p class="dim">${esc(EFFECTS[role])}</p>
        ${c.preview ? '' : `<div class="row">${p.btn(advertised ? 'Advertised' : 'Advertise the job ' + money(ADVERT_COST), () => void c.deal((old) => advertise(old, me.id, role)), 'primary', !!advertised)}${p.btn('Sack ' + money(severance(s, role)), () => void c.deal((old) => sack(old, me.id, role)), '', level <= 1 && !head)}</div>`}
      </div>
      <h3>Applicants</h3>
      ${
        advertised
          ? `<p class="dim">${list.length} of ${MAX_APPLICANTS} have applied${due ? '. The rest arrive over the next ' + due + (due === 1 ? ' matchday.' : ' matchdays.') : '.'}</p><div class="cards">${people}</div>`
          : '<p class="dim">Nobody has applied. Advertise the job and people will answer over the next few matchdays.</p>'
      }`,
    );
  },
});

/** The inbox as message cards. */
export const inboxView: View = {
  title: 'Inbox',
  render(box, c) {
    const messages = inbox(c.s);
    const icon: Record<string, string> = { result: '⚽', injury: '✚', suspension: '▮', deal: '⇄', staff: '⚙', season: '★', board: '▤', rumour: '?' };
    box.innerHTML = messages.length
      ? `<ul class="mail">${messages
          .slice(0, 60)
          .map(
            (m) =>
              `<li class="${m.kind}"><span class="ic" aria-hidden="true">${icon[m.kind] ?? '•'}</span><div><small>${m.round ? 'Matchday ' + matchdayAt(m.round - 1, c.s.sides.length) : 'Pre-season'}</small><p>${esc(m.text)}</p></div></li>`,
          )
          .join('')}</ul>`
      : '<p class="dim">Nothing yet. News arrives as the season is played.</p>';
  },
};

/** Team management menu. */
export const teamView: View = {
  title: 'Team management',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `<div class="tiles three">
        ${p.tile('Squad', 'Players, fitness, contracts', () => c.open(squadView))}
        ${p.tile('Tactics', 'Formation and approach', () => c.open(tacticsView))}
        ${p.tile('Dressing room', 'Leaders, groups and mood', () => c.open(dressingRoomView))}
        ${p.tile('Set pieces', 'Penalty, free-kick and corner takers', () => c.open(setPiecesView))}
        ${p.tile('Line-up', 'Review the next match', () => c.open(lineupView))}
      </div>`,
    );
  },
};

/** Starting line-up and reserves, with contract, wages, ratings and match availability. */
export const squadView: View = {
  title: 'Squad',
  render(box, c) {
    const s = c.s;
    const me = s.sides[0];
    const book = conditionAt(s);
    const page = new Page();
    const rank = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
    const orders: Record<string, (a: (typeof me.starters)[number], b: (typeof me.starters)[number]) => number> = {
      overall: (a, b) => ovrOf(b) - ovrOf(a),
      role: (a, b) => rank[a.role] - rank[b.role] || ovrOf(b) - ovrOf(a),
      wage: (a, b) => wageOf(b) - wageOf(a),
      contract: (a, b) => yearsLeft(a) - yearsLeft(b),
    };
    const order = sortKey in orders ? sortKey : 'overall';
    const borrowed = new Set(
      marketOf(s)
        .deals.filter((d) => d.kind === 'loan' && d.to === me.id)
        .map((d) => d.uid),
    );
    const row = (q: (typeof me.starters)[number]) => {
      const cond = conditionOf(book, q.uid);
      const status = [
        cond.injured > 0 ? `<span class="tag bad">Injured ${cond.injured}</span>` : '',
        cond.banned > 0 ? `<span class="tag bad">Banned ${cond.banned}</span>` : '',
        borrowed.has(q.uid) ? '<span class="tag">On loan</span>' : '',
      ].join('');
      const release =
        c.preview || borrowed.has(q.uid)
          ? ''
          : page.btn(
              'Release',
              () => void (confirm('Release ' + q.name + '? He leaves for nothing and becomes a free agent.') && c.deal((old) => releasePlayer(old, q.uid))),
            );
      const rank = c.preview
        ? `<span class="dim">${RANK_NAMES[rankOfPlayer(s, q.uid)]}</span>`
        : page.select(
            'Rank of ' + q.name,
            SQUAD_RANKS.map((k): [string, string] => [k, RANK_NAMES[k]]),
            rankOfPlayer(s, q.uid),
            (v) => {
              const r = setRank(s, q.uid, v as SquadRank);
              if (!r.ok) c.note(r.reason);
              else void c.edit(() => r.season);
            },
          );
      const tone = ovrOf(q) >= 80 ? 'elite' : ovrOf(q) >= 70 ? 'good' : ovrOf(q) >= 60 ? 'mid' : 'low';
      return `<div class="plc ${cond.injured > 0 || cond.banned > 0 ? 'out' : ''}">
        <div class="pc-ovr ${tone}"><b>${ovrOf(q)}</b><span class="role-label role-${roleGroup(q.role)}">${esc(q.role)}</span></div>
        <div class="pc-main">
          <div class="pc-name">${face(q.uid, 30, clubColour(me.name))} ${c.preview ? esc(q.name) : page.btn(q.name, () => c.open(playerView(q.uid)), 'squad-player')}${status}</div>
          <div class="pc-meta"><span title="Contract years left">⏳ ${yearsLeft(q)}y</span><span title="Weekly wage">💰 ${money(wageOf(q))}</span>${ring(cond.fitness, 'Fitness')}</div>
          <div class="pc-actions">${rank}${release}</div>
        </div>
      </div>`;
    };
    const table = (title: string, players: typeof me.starters, sorted: boolean) =>
      `<h3>${title}</h3><div class="plcs" aria-label="${title}">${(sorted ? [...players].sort(orders[order]) : players).map(row).join('') || '<p class="dim">No players.</p>'}</div>`;
    const warn = missingCover(me, book);
    const total = me.starters.length + me.bench.length;
    page.mount(
      box,
      `<div class="stats-row"><div class="stat"><span>Players</span><b>${total} of ${MAX_SQUAD_SIZE}</b></div><div class="stat"><span>Weekly wages</span><b>${money([...me.starters, ...me.bench].reduce((a, q) => a + wageOf(q), 0))}</b></div></div>
      ${total >= MAX_SQUAD_SIZE ? '<p class="warn">Your squad is full. Release or sell a player before you sign anyone.</p>' : ''}
      ${rankMismatches(s)
        .map((m) => `<p class="warn">${esc(m.note)}</p>`)
        .join('')}
      ${warn.length ? `<p class="warn">No cover for ${esc(warn.join(', '))}.</p>` : ''}
      ${page.select(
        'Sort reserves by',
        [
          ['overall', 'Overall'],
          ['role', 'Position'],
          ['wage', 'Wage'],
          ['contract', 'Contract'],
        ],
        order,
        (v) => {
          sortKey = v;
          c.refresh();
        },
      )}${table('Starting line-up', me.starters, false)}${table('Reserves', me.bench, true)}`,
    );
  },
};
let sortKey = 'overall';

/** Formation, match approach and the eleven in each slot of the shape. */
let pickedSlot: number | null = null;
export const tacticsView: View = {
  title: 'Tactics',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const mind = s.mentality ?? 'balanced';
    if (pickedSlot !== null && pickedSlot >= me.starters.length) pickedSlot = null;
    const slots = FORMATIONS[s.format][me.formation ?? 1].slots;
    const issues = new Map(lineupIssues(s).map((x) => [x.slot, x]));
    const squad = [...me.starters, ...me.bench].sort((a, b) => ovrOf(b) - ovrOf(a));
    const rows = me.starters
      .map((player, i) => {
        const issue = issues.get(i);
        const choices: [string, string][] = squad.map((q) => [
          q.uid,
          q.name + ' · ' + q.role + ' ' + ovrOf(q) + (me.starters.includes(q) && q.uid !== player.uid ? ' (in the eleven)' : ''),
        ]);
        return `<li class="slot${issue ? ' off' : ''}"><span class="tag role-label role-${roleGroup(slots[i].role)}">${esc(slots[i].role)}</span>${
          issue
            ? `<span class="warn" role="img" aria-label="Out of position" title="${esc(player.name)} is a ${issue.player.role} playing as ${issue.expected}">!</span>`
            : '<span class="ok-mark" aria-hidden="true"></span>'
        }${p.select('Player for position ' + (i + 1), choices, player.uid, (v) => {
          const r = setSlot(s, i, v);
          if (!r.ok) c.note(r.reason);
          else void c.edit(() => r.season);
        })}${p.select(
          'Instruction for ' + player.name,
          INSTRUCTIONS.map((k): [string, string] => [k, INSTRUCTION_NAMES[k]]),
          s.instructions?.[player.uid] ?? 'balanced',
          (v) => {
            const r = setInstruction(s, player.uid, v as Instruction);
            if (!r.ok) c.note(r.reason);
            else void c.edit(() => r.season);
          },
        )}</li>`;
      })
      .join('');
    p.mount(
      box,
      `<h3>Approach</h3><div class="seg">${MENTALITIES.map((m) => `<span class="${m === mind ? 'on' : ''}">${p.btn(m[0].toUpperCase() + m.slice(1), () => void c.edit((old) => ({ ...old, mentality: m })), m === mind ? 'primary' : '')}</span>`).join('')}</div>
      <h3>Formation</h3><div>${p.select(
        'Formation',
        formationChoices(s).map((f) => [String(f.index), f.name]),
        String(me.formation ?? 1),
        (v) => {
          const r = setFormation(s, Number(v));
          if (!r.ok) c.note(r.reason);
          else void c.edit(() => r.season);
        },
      )}</div><p class="dim">Changing the formation changes the shape only. Your players stay where you put them, and a <b class="warn">!</b> marks anyone out of position.</p>
      <h3>Starting eleven${issues.size ? ` <span class="warn">${issues.size} out of position</span>` : ''}</h3>
      ${tacticsSvg(
        me.starters.map((q, i) => ({ name: q.name, ovr: ovrOf(q), role: q.role, off: issues.has(i) })),
        slots,
        pickedSlot,
        (i) =>
          p.open(() => {
            if (pickedSlot === null || pickedSlot === i) pickedSlot = pickedSlot === i ? null : i;
            else {
              const r = setSlot(s, pickedSlot, me.starters[i].uid);
              pickedSlot = null;
              if (!r.ok) c.note(r.reason);
              else void c.edit(() => r.season);
              return;
            }
            c.refresh();
          }),
      )}
      <p class="dim">${pickedSlot === null ? 'Tap a player, then another player or a reserve to swap.' : 'Now tap a player or a reserve to swap with ' + esc(me.starters[pickedSlot].name) + '.'}</p>
      <div class="bench-strip">${me.bench
        .slice()
        .sort((a, b) => ovrOf(b) - ovrOf(a))
        .map(
          (q) =>
            `<button class="chip" ${p.open(() => {
              if (pickedSlot === null) return c.note('Tap a player on the pitch first.');
              const r = setSlot(s, pickedSlot, q.uid);
              pickedSlot = null;
              if (!r.ok) c.note(r.reason);
              else void c.edit(() => r.season);
            })}><b>${ovrOf(q)}</b> <span class="role-label role-${roleGroup(q.role)}">${esc(q.role)}</span> ${esc(q.name)}</button>`,
        )
        .join('')}</div>
      <details><summary>Positions and instructions as a list</summary><ul class="rows slots">${rows}</ul></details>
      <p>${p.btn('Pick the best eleven', () => {
        const r = pickBestXI(s);
        if (!r.ok) c.note(r.reason);
        else void c.edit(() => r.season);
      })}</p>
      <h3>Captain</h3>${p.select('Captain', [['', 'None'], ...squad.map((q): [string, string] => [q.uid, q.name])], s.captain ?? '', (v) => {
        const r = setCaptain(s, v || undefined);
        if (!r.ok) c.note(r.reason);
        else void c.edit(() => r.season);
      })}
      <h3>Saved line-ups</h3>
      <ul class="rows">${
        lineupsOf(s)
          .map(
            (l, i) =>
              `<li>${esc(l.name)} ${p.btn('Load', () => {
                const r = loadLineup(s, i);
                if (!r.ok) c.note(r.reason);
                else {
                  void c.edit(() => r.season);
                  if (r.message) c.note(r.message);
                }
              })}${p.btn('Delete', () => {
                const r = deleteLineup(s, i);
                if (!r.ok) c.note(r.reason);
                else void c.edit(() => r.season);
              })}</li>`,
          )
          .join('') || '<li class="dim">None yet.</li>'
      }</ul>
      <p>${p.btn('Save this line-up', () => {
        const r = saveLineup(s);
        if (!r.ok) c.note(r.reason);
        else {
          void c.edit(() => r.season);
          if (r.message) c.note(r.message);
        }
      })}</p>
      <p class="dim">A defensive approach protects a lead; an attacking one scores more and concedes more. A player out of position is a little slower and tires sooner.</p>`,
    );
  },
};

/** Who takes penalties, free kicks and corners. */
export const setPiecesView: View = {
  title: 'Set pieces',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const labels: Record<TakerKind, string> = { penalty: 'Penalties', freeKick: 'Free kicks', corner: 'Corners' };
    const pool = [...me.starters, ...me.bench].filter((q) => q.role !== 'GK');
    p.mount(
      box,
      `<div class="pick-grid">${TAKER_KINDS.map((kind) =>
        p.select(labels[kind], [['', 'Automatic'], ...pool.map((q) => [q.uid, q.name] as [string, string])], me.takers?.[kind] ?? '', (v) => {
          const r = setTaker(s, kind, v || undefined);
          if (!r.ok) c.note(r.reason);
          else void c.edit(() => r.season);
        }),
      ).join('')}</div>`,
    );
  },
};
