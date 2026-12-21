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

import { conditionAt, formationChoices, setFormation, setTaker, youthOf, TAKER_KINDS, type TakerKind } from '../../game/league';
import {
  balance,
  fixtureNet,
  loanFee,
  MAX_STAFF_LEVEL,
  ovrOf,
  squadOf,
  staffOf,
  stadiumWork,
  upgradeCost,
  upgradeStaff,
  wageBill,
  wageOf,
  marketOf,
  STAFF_LABELS,
  STAFF_ROLES,
  BUILD_MATCHDAYS,
  type StaffRole,
} from '../../game/market';
import { inbox } from '../../game/inbox';
import { matchdayAt } from '../../game/fixtures';
import { stadiumNameOf, ticketPriceOf } from '../../game/clubInfo';
import { youthRating } from '../../game/regions';
import { SCOUT_ERROR } from '../../game/scouting';
import { activeBands, ageLabel, BANDS, GRADUATE_AGE, MIN_PROMOTE_AGE, trainingBonus, youthOvr } from '../../game/youth';
import { promoteFirst, promoteTeam, teamsOf } from '../../game/academyActions';
import { yearsLeft } from '../../game/contracts';
import { conditionOf, MENTALITIES, missingCover } from '../../game/condition';
import { bar, esc, money, pips, ring, roleGroup, Page } from './kit';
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
        ${p.tile('Staff', 'Departments and upgrades', () => c.open(staffView))}
        ${p.tile('Board', 'Goals, confidence and the press', () => c.open(boardView))}
        ${p.tile('Inbox', 'News about your club', () => c.open(inboxView))}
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

/** Budget, wages, income per fixture and the list of deals so far. */
export const financesView: View = {
  title: 'Finances',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const staff = staffOf(s, me.id);
    const bill = wageBill(me, staff);
    const perMatch = fixtureNet(me, staff, 0, 0);
    const names = new Map(s.sides.flatMap((x) => squadOf(x)).map((q) => [q.uid, q.name]));
    const label = (d: { kind: string; uid: string; from: string; to: string }) => {
      if (d.kind === 'staff') return 'Upgrade: ' + (STAFF_LABELS[d.uid as StaffRole] ?? d.uid);
      if (d.kind === 'hire') return 'Hired ' + (d.uid.split('|')[2] ?? 'staff');
      if (d.kind === 'advert') return 'Advert: ' + (STAFF_LABELS[d.uid as StaffRole] ?? d.uid);
      if (d.kind === 'sack') return 'Severance: ' + (STAFF_LABELS[d.uid as StaffRole] ?? d.uid);
      if (d.kind === 'scout') return 'Scouting: ' + (names.get(d.uid) ?? 'a player');
      return { transfer: 'Transfer', loan: 'Loan', renewal: 'Renewal', free: 'Free signing' }[d.kind] + ': ' + (names.get(d.uid) ?? d.uid);
    };
    const mine = marketOf(s)
      .deals.filter((d) => d.to === me.id || d.from === me.id)
      .reverse();
    p.mount(
      box,
      `<div class="stats-row">
        <div class="stat"><span>Budget</span><b>${money(balance(s, me.id))}</b></div>
        <div class="stat"><span>Wage bill</span><b>${money(bill)}</b></div>
        <div class="stat"><span>Gate and sponsors per fixture</span><b>${money(perMatch)}</b></div>
        <div class="stat"><span>Win bonus</span><b>${money(fixtureNet(me, staff, 1, 0) - perMatch)}</b></div>
      </div>
      <h3>Deals</h3>
      ${
        mine.length
          ? `<ul class="rows">${mine.map((d) => `<li><span>${esc(label(d))}</span><span class="dim">${d.round ? 'Matchday ' + matchdayAt(d.round - 1, s.sides.length) : 'Pre-season'}</span><b class="${d.to === me.id ? 'neg' : 'pos'}">${d.to === me.id ? '-' : '+'}${money(d.fee)}</b></li>`).join('')}</ul>`
          : c.preview
            ? '<p class="dim">No deals yet.</p>'
            : '<p class="dim">No deals yet. Buy or sell through Transfers and upgrade through Staff.</p>'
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
      ${c.preview ? '' : '<p>' + p.btn(teams < BANDS ? 'Upgrade the academy' : 'Academy staff', () => c.open(staffView)) + '</p>'}`,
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
    const card = (y: (typeof kids)[number]) => {
      const high = Math.min(99, y.potential + trainingBonus(staff.training));
      const pot = range ? Math.max(1, high - range) + '–' + (high + range) : String(high);
      const actions = c.preview
        ? ''
        : `<div class="row">${top ? '' : p.btn('To ' + ageLabel(band + 1), () => void c.deal((old) => promoteTeam(old, y.uid)))}${p.btn('First team', () => void c.deal((old) => promoteFirst(old, y.uid)), 'primary')}</div>`;
      return `<div class="pcard ${roleGroup(y.role)}"><span class="role">${esc(y.role)} · age ${y.age}</span><b>${esc(y.name)}</b><span class="ovr">${youthOvr(y, staff.training)}</span><small>Potential ${pot}</small>${actions}</div>`;
    };
    p.mount(
      box,
      `<p class="dim">${kids.length} players in the ${ageLabel(band)}.</p><div class="cards">${kids.map(card).join('') || '<p class="dim">Nobody here.</p>'}</div>`,
    );
  },
});

/** The stadium: level, build progress and the upgrade. */
export const stadiumView: View = {
  title: 'Stadium',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const level = staffOf(s, me.id).stadium;
    const building = stadiumWork(s, me.id);
    const done = BUILD_MATCHDAYS - building;
    p.mount(
      box,
      `<h3>${esc(stadiumNameOf(me))}</h3><div class="stadium-art" aria-hidden="true"><svg viewBox="0 0 320 120"><ellipse cx="160" cy="70" rx="140" ry="42" fill="#14532d" stroke="#86efac" stroke-width="3"/><rect x="90" y="52" width="140" height="36" fill="none" stroke="#bbf7d0" stroke-width="2"/><circle cx="160" cy="70" r="9" fill="none" stroke="#bbf7d0" stroke-width="2"/>${Array.from({ length: level }, (_, i) => `<path d="M${20 + i * 6} ${70 - 30 - i * 5} Q160 ${4 - i * 2} ${300 - i * 6} ${70 - 30 - i * 5}" fill="none" stroke="#94a3b8" stroke-width="2"/>`).join('')}</svg></div>
      <div class="stats-row"><div class="stat"><span>Stadium level</span><b>${pips(level, MAX_STAFF_LEVEL)}</b></div><div class="stat"><span>Extra income</span><b>${money((level - 1) * 80)} per fixture</b></div><div class="stat"><span>Standard ticket</span><b>${ticketPriceOf(me)}</b></div></div>
      ${building ? `<h3>Extension under way</h3>${bar((done / BUILD_MATCHDAYS) * 100, 'build')}<p class="dim">${building} matchday${building === 1 ? '' : 's'} left. It earns nothing until it opens.</p>` : ''}
      <p>${
        building
          ? p.btn('Building…', () => {}, '', true)
          : level >= MAX_STAFF_LEVEL
            ? p.btn('Fully built', () => {}, '', true)
            : p.btn('Build extension for ' + money(upgradeCost(level + 1)), () => void c.deal((old) => upgradeStaff(old, me.id, 'stadium')), 'primary')
      }</p>`,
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
    const icon: Record<string, string> = { result: '⚽', injury: '✚', suspension: '▮', deal: '⇄', staff: '⚙', season: '★', board: '▤' };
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
    const row = (q: (typeof me.starters)[number]) => {
      const cond = conditionOf(book, q.uid);
      const status = [
        cond.injured > 0 ? `<span class="tag bad">Injured ${cond.injured}</span>` : '',
        cond.banned > 0 ? `<span class="tag bad">Banned ${cond.banned}</span>` : '',
      ].join('');
      return `<tr><td>${c.preview ? esc(q.name) : page.btn(q.name, () => c.open(playerView(q.uid)), 'squad-player')}${status}</td><td><span class="role-label role-${roleGroup(q.role)}">${esc(q.role)}</span></td><td>${yearsLeft(q)}</td><td>${money(wageOf(q))}</td><td>${ovrOf(q)}</td><td>${ring(cond.fitness, 'Fitness')}</td></tr>`;
    };
    const table = (title: string, players: typeof me.starters) =>
      `<h3>${title}</h3><div class="scroll-x"><table class="grid squad-table" aria-label="${title}"><thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Contract (yr)</th><th scope="col">Weekly wage</th><th scope="col">Overall</th><th scope="col">Fitness</th></tr></thead><tbody>${players.map(row).join('') || '<tr><td colspan="6">No players.</td></tr>'}</tbody></table></div>`;
    const warn = missingCover(me, book);
    page.mount(
      box,
      `${warn.length ? `<p class="warn">No cover for ${esc(warn.join(', '))}.</p>` : ''}${table('Starting line-up', me.starters)}${table('Reserves', me.bench)}`,
    );
  },
};

/** Formation and match approach. */
export const tacticsView: View = {
  title: 'Tactics',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const mind = s.mentality ?? 'balanced';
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
      )}</div><p class="dim">A defensive approach protects a lead; an attacking one scores more and concedes more.</p>`,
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
