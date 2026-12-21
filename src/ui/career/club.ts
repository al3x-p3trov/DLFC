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

import { conditionAt, formationChoices, setFormation, setTaker, youthOf, TAKER_KINDS, type TakerKind, schedule } from '../../game/league';
import {
  balance,
  fixtureNet,
  loanFee,
  MAX_STAFF_LEVEL,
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
  BUILD_FIXTURES,
  type StaffRole,
} from '../../game/market';
import { inbox } from '../../game/inbox';
import { youthRating } from '../../game/regions';
import { SCOUT_ERROR } from '../../game/scouting';
import { ageLabel, BANDS, trainingBonus, youthOvr } from '../../game/youth';
import { yearsLeft } from '../../game/contracts';
import { conditionOf, isAvailable, MENTALITIES, missingCover } from '../../game/condition';
import { bar, esc, money, pips, ring, roleGroup, Page } from './kit';
import { candidates, headsOf, hire, JOB_TITLES, PEOPLE_ROLES, type PeopleRole } from '../../game/staffing';
import type { View } from './shell';
import { trainingView } from './training';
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
  title: 'Club',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `<div class="tiles three">
        ${p.tile('Finances', 'Budget, wages, income and deals', () => c.open(financesView))}
        ${p.tile('Academy', 'Youth ladder U9 to U21', () => c.open(academyView))}
        ${p.tile('Stadium', 'Capacity and building work', () => c.open(stadiumView))}
        ${p.tile('Staff', 'Departments and upgrades', () => c.open(staffView))}
        ${p.tile('Board', 'Goals, confidence and the press', () => c.open(boardView))}
        ${p.tile('Training', 'Schedule, programmes, retraining', () => c.open(trainingView))}
        ${p.tile('Inbox', 'News about your club', () => c.open(inboxView))}
        ${p.tile('Team management', 'Squad, tactics, set pieces', () => c.open(teamView))}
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
          ? `<ul class="rows">${mine.map((d) => `<li><span>${esc(label(d))}</span><span class="dim">after fixture ${d.round}</span><b class="${d.to === me.id ? 'neg' : 'pos'}">${d.to === me.id ? '-' : '+'}${money(d.fee)}</b></li>`).join('')}</ul>`
          : '<p class="dim">No deals yet. Buy, sell and upgrade from Market and Staff.</p>'
      }`,
    );
  },
};

/** The youth ladder, seven columns of prospects with potential ranges set by scouting. */
export const academyView: View = {
  title: 'Academy',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const staff = staffOf(s, me.id);
    const range = SCOUT_ERROR[Math.max(0, Math.min(5, staff.scout))];
    const ladder = youthOf(s);
    const cols = Array.from({ length: BANDS }, (_, i) => BANDS - 1 - i).map((band) => {
      const kids = ladder.filter((y) => y.band === band);
      return `<div class="lane"><h4>${ageLabel(band)}</h4>${
        kids
          .map((y) => {
            const top = Math.min(99, y.potential + trainingBonus(staff.training));
            const pot = range ? Math.max(1, top - range) + '–' + (top + range) : String(top);
            return `<div class="pcard ${roleGroup(y.role)}"><span class="role">${esc(y.role)}</span><b>${esc(y.name)}</b><span class="ovr">${youthOvr(y, staff.training)}</span><small>Potential ${pot}</small></div>`;
          })
          .join('') || '<p class="dim">Nobody</p>'
      }</div>`;
    });
    p.mount(
      box,
      `<div class="stats-row"><div class="stat"><span>Regional youth rating</span><b>${youthRating(me.id)} of 5</b></div><div class="stat"><span>Academy level</span><b>${staff.academy} of ${MAX_STAFF_LEVEL}</b></div><div class="stat"><span>Training level</span><b>${staff.training} of ${MAX_STAFF_LEVEL}</b></div></div>
      <p class="dim">Players move up a band each summer and join the first team at 21. A better scout narrows the potential range.</p>
      <div class="ladder">${cols.join('')}</div>
      <p>${p.btn('Upgrade the academy', () => c.open(staffView))}</p>`,
    );
  },
};

/** The stadium: level, build progress and the upgrade. */
export const stadiumView: View = {
  title: 'Stadium',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const level = staffOf(s, me.id).stadium;
    const building = stadiumWork(s, me.id);
    const done = BUILD_FIXTURES - building;
    p.mount(
      box,
      `<div class="stadium-art" aria-hidden="true"><svg viewBox="0 0 320 120"><ellipse cx="160" cy="70" rx="140" ry="42" fill="#14532d" stroke="#86efac" stroke-width="3"/><rect x="90" y="52" width="140" height="36" fill="none" stroke="#bbf7d0" stroke-width="2"/><circle cx="160" cy="70" r="9" fill="none" stroke="#bbf7d0" stroke-width="2"/>${Array.from({ length: level }, (_, i) => `<path d="M${20 + i * 6} ${70 - 30 - i * 5} Q160 ${4 - i * 2} ${300 - i * 6} ${70 - 30 - i * 5}" fill="none" stroke="#94a3b8" stroke-width="2"/>`).join('')}</svg></div>
      <div class="stats-row"><div class="stat"><span>Stadium level</span><b>${pips(level, MAX_STAFF_LEVEL)}</b></div><div class="stat"><span>Extra income</span><b>${money((level - 1) * 80)} per fixture</b></div></div>
      ${building ? `<h3>Extension under way</h3>${bar((done / BUILD_FIXTURES) * 100, 'build')}<p class="dim">${building} fixture${building === 1 ? '' : 's'} left. It earns nothing until it opens.</p>` : ''}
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
          return `<div class="card dept"><h4>${esc(JOB_TITLES[role as PeopleRole])}</h4><p><b>${esc(head?.name ?? 'Interim head')}</b> <span class="dim">${head ? 'ability ' + head.ability : 'club appointee'}</span></p>${pips(level, MAX_STAFF_LEVEL)}<p class="dim">${esc(EFFECTS[role])}</p>${level >= MAX_STAFF_LEVEL ? p.btn('Top level', () => {}, '', true) : p.btn('Find a better one', () => c.open(hireView(role as PeopleRole)), 'primary')}</div>`;
        return `<div class="card dept"><h4>${esc(STAFF_LABELS[role])}</h4>${pips(level, MAX_STAFF_LEVEL)}<p class="dim">${esc(EFFECTS[role])}</p>${action}</div>`;
      }).join('')}</div>`,
    );
  },
};

/** Candidates for one people department: name, ability, the level they would give and the fee. */
export const hireView = (role: PeopleRole): View => ({
  title: 'Hire: ' + JOB_TITLES[role],
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const me = s.sides[0];
    const level = staffOf(s, me.id)[role];
    const head = headsOf(s)[role];
    p.mount(
      box,
      `<p class="dim">Now: <b>${esc(head?.name ?? 'Interim head')}</b>, level ${level}. Budget ${money(balance(s, me.id))}. A new head only helps if the level is higher.</p><div class="cards">${candidates(
        s,
        role,
      )
        .map((x) => {
          const better = x.level > level;
          return `<div class="pcard mid"><span class="role">${esc(JOB_TITLES[role].toUpperCase())}</span><b>${esc(x.name)}</b><span class="ovr">${x.ability}</span><small>Gives level ${x.level} ${better ? '(+' + (x.level - level) + ')' : '(no gain)'}</small>${pips(x.level, MAX_STAFF_LEVEL)}${p.btn('Hire ' + money(x.fee), () => void c.deal((old) => hire(old, me.id, x.id)), better ? 'primary' : '', !better)}</div>`;
        })
        .join('')}</div>`,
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
              `<li class="${m.kind}"><span class="ic" aria-hidden="true">${icon[m.kind] ?? '•'}</span><div><small>${m.round ? 'After match ' + m.round : 'Pre-season'}</small><p>${esc(m.text)}</p></div></li>`,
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
      </div>`,
    );
  },
};

/** The first team and bench as player cards with fitness rings and availability. */
export const squadView: View = {
  title: 'Squad',
  render(box, c) {
    const s = c.s;
    const me = s.sides[0];
    const book = conditionAt(s);
    const page = new Page();
    const card = (q: (typeof me.starters)[number], starter: boolean) => {
      const cond = conditionOf(book, q.uid);
      const ok = isAvailable(cond);
      const status =
        cond.injured > 0 ? `<span class="tag bad">Injured ${cond.injured}</span>` : cond.banned > 0 ? `<span class="tag bad">Banned ${cond.banned}</span>` : '';
      return `<div ${page.open(() => c.open(playerView(q.uid)))} class="pcard ${roleGroup(q.role)}${ok ? '' : ' out'}"><span class="role">${esc(q.role)}</span><b>${esc(q.name)}</b><span class="ovr">${q.ovr ?? 50}</span>${ring(cond.fitness, 'Fitness')}<small>${yearsLeft(q)} yr · wage ${money(wageOf(q))}${starter ? '' : ' · bench'}</small>${status}</div>`;
    };
    const warn = missingCover(me, book);
    page.mount(
      box,
      `${warn.length ? `<p class="warn">No cover for ${esc(warn.join(', '))}.</p>` : ''}<h3>Starting line-up</h3><div class="cards">${me.starters.map((q) => card(q, true)).join('')}</div><h3>Bench</h3><div class="cards">${me.bench.map((q) => card(q, false)).join('') || '<p class="dim">No bench players.</p>'}</div>`,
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

void schedule;
