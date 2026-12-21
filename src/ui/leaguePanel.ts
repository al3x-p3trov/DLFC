/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import {
  createSeason,
  formationChoices,
  standings,
  record,
  rollover,
  next,
  schedule,
  setFormation,
  setTaker,
  youthOf,
  TAKER_KINDS,
  type TakerKind,
  conditionAt,
  type Season,
  type Result,
} from '../game/league';
import {
  askingPrice,
  balance,
  bid,
  dealsDone,
  loanFee,
  MAX_DEALS,
  MAX_STAFF_LEVEL,
  sell,
  squadOf,
  staffOf,
  stadiumWork,
  upgradeCost,
  upgradeStaff,
  valueOf,
  wageOf,
  STAFF_ROLES,
  STAFF_LABELS,
  type BidResult,
} from '../game/market';
import { inbox } from '../game/inbox';
import { youthRating } from '../game/regions';
import { SCOUT_ERROR, scoutedRating } from '../game/scouting';
import { ageLabel, BANDS, trainingBonus, youthOvr } from '../game/youth';
import { freeAgents, MAX_YEARS, renew, renewalCost, signFree, signingBonus, yearsLeft } from '../game/contracts';
import { canMove, changeClub, clubStrength, jobOffers, resign } from '../game/jobs';
import { conditionOf, isAvailable, MENTALITIES, missingCover } from '../game/condition';
import { saved, validateSave } from '../game/leagueSave';
import { selectSide, type Member, type Fixture } from '../sim/clubs';
import type { MatchFormat } from '../sim/config';
export type Launch = (teams: Fixture, season?: Season) => void;
export function leaguePanel(modal: HTMLDialogElement, format: MatchFormat, launch: Launch) {
  const panel = document.createElement('section');
  const message = document.createElement('p');
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin:10px 0';
  const table = document.createElement('div');
  panel.append(message, actions, table);
  let current: Season | undefined;
  let busy = false;
  /** The market section stays open across refreshes so the result of a deal stays visible. */
  let marketOpen = false;
  let worker: Worker | undefined;
  modal.addEventListener('close', () => worker?.terminate());
  function fail(e: unknown) {
    busy = false;
    message.textContent = String(e);
    actions.inert = false;
  }
  function button(label: string, fn: () => void | Promise<void>) {
    const b = document.createElement('button');
    b.textContent = label;
    b.className = 'btn';
    b.style.padding = '9px';
    b.onclick = async () => {
      if (busy) return;
      try {
        await fn();
      } catch (e) {
        fail(e);
      }
    };
    actions.append(b);
  }
  async function refresh() {
    current = await saved();
    busy = false;
    actions.inert = false;
    actions.replaceChildren();
    table.replaceChildren();
    message.textContent = '';
    const s = current;
    if (s) {
      const complete = s.log.length === 12;
      message.textContent =
        'Season ' +
        s.year +
        ' / ' +
        s.sides[0].name +
        ' / ' +
        s.format +
        ' / ' +
        (complete ? 'Champions: ' + standings(s)[0].name : 'Fixture ' + (s.log.length + 1) + ' of 12') +
        (s.unemployed ? ' / Unemployed' : '');
      if (!complete) {
        const f = next(s);
        message.textContent += ' - ' + schedule[f.index].map((i) => s.sides[i].name).join(' v ');
        if (f.managed && !s.unemployed)
          button('Play fixture', () => {
            modal.close();
            launch(f.teams, s);
          });
        button('Simulate', () => advance(false));
        button('Holiday to end', () => advance(true));
      } else
        button('Next season', async () => {
          await saved((old) => rollover(old!));
          await refresh();
        });
      button('Backup', () => {
        const link = document.createElement('a');
        link.download = 'dream-fc-season-' + s.year + '.json';
        link.href = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }));
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      });
      const book = conditionAt(s);
      const approach = document.createElement('p');
      approach.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:10px 0';
      approach.append('Approach:');
      for (const m of MENTALITIES) {
        const b = document.createElement('button');
        b.className = 'btn';
        b.style.padding = '6px 10px';
        b.textContent = m[0].toUpperCase() + m.slice(1);
        b.setAttribute('aria-pressed', String((s.mentality ?? 'balanced') === m));
        b.onclick = () => {
          if (busy) return;
          saved((old) => ({ ...old!, mentality: m }))
            .then(refresh)
            .catch(fail);
        };
        approach.append(b);
      }
      const shape = document.createElement('select');
      shape.setAttribute('aria-label', 'Formation');
      shape.style.cssText = 'padding:6px;font:inherit;color:#102234;background:white';
      for (const f of formationChoices(s)) shape.add(new Option(f.name, String(f.index), false, f.index === (s.sides[0].formation ?? 1)));
      shape.onchange = () => {
        if (busy) return;
        const picked = setFormation(s, Number(shape.value));
        if (!picked.ok) {
          message.textContent = picked.reason;
          shape.value = String(s.sides[0].formation ?? 1);
          return;
        }
        saved(() => picked.season)
          .then(refresh)
          .catch(fail);
      };
      approach.append(' Formation:', shape);
      const setPieces = document.createElement('p');
      setPieces.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:6px 0';
      setPieces.append('Takers:');
      const labels: Record<TakerKind, string> = { penalty: 'Penalties', freeKick: 'Free kicks', corner: 'Corners' };
      for (const kind of TAKER_KINDS) {
        const pick = document.createElement('select');
        pick.setAttribute('aria-label', labels[kind]);
        pick.style.cssText = 'padding:6px;font:inherit;color:#102234;background:white;max-width:150px';
        pick.add(new Option(labels[kind] + ': automatic', ''));
        for (const p of [...s.sides[0].starters, ...s.sides[0].bench].filter((q) => q.role !== 'GK'))
          pick.add(new Option(labels[kind] + ': ' + p.name, p.uid, false, s.sides[0].takers?.[kind] === p.uid));
        pick.onchange = () => {
          if (busy) return;
          const r = setTaker(s, kind, pick.value || undefined);
          if (!r.ok) {
            message.textContent = r.reason;
            return;
          }
          saved(() => r.season)
            .then(refresh)
            .catch(fail);
        };
        setPieces.append(pick);
      }
      const club = s.sides[0];
      const squad = [...club.starters, ...club.bench];
      const out = squad.filter((p) => !isAvailable(conditionOf(book, p.uid)));
      const status = document.createElement('p');
      status.style.cssText = 'margin:6px 0;font-size:14px';
      const tired = squad.filter((p) => conditionOf(book, p.uid).fitness < 70).length;
      const notes = out.map((p) => {
        const c = conditionOf(book, p.uid);
        return p.name + (c.injured > 0 ? ' (injured, ' + c.injured + ' matches)' : ' (suspended, ' + c.banned + ' match' + (c.banned > 1 ? 'es' : '') + ')');
      });
      status.textContent =
        (notes.length ? 'Unavailable: ' + notes.join(', ') + '. ' : 'Everyone is available. ') +
        (tired ? tired + ' tired players. ' : '') +
        (missingCover(club, book).length ? 'Warning: no cover for ' + missingCover(club, book).join(', ') + '.' : '');
      table.append(approach, setPieces, status, ...(s.unemployed ? [] : [market(s)]), jobs(s), mail(s));
      const grid = document.createElement('table');
      grid.style.cssText = 'width:100%;font-size:14px;text-align:right;margin-bottom:12px';
      function row(cells: (string | number)[], highlight = false) {
        const tr = grid.insertRow();
        if (highlight) tr.style.color = '#9be5da';
        for (const text of cells) tr.insertCell().textContent = String(text);
        tr.cells[0].style.textAlign = 'left';
      }
      row(['Club', 'P', 'W', 'D', 'L', 'GD', 'Pts']);
      for (const t of standings(s)) row([t.name, t.p, t.w, t.d, t.l, t.gf - t.ga, t.pts], t.i === 0);
      table.append(grid);
      const log = document.createElement('details');
      const heading = document.createElement('summary');
      heading.textContent = 'Fixtures and scorers';
      log.append(heading);
      schedule.forEach(([h, a], i) => {
        const r = s.log[i];
        const line = document.createElement('p');
        line.style.margin = '9px 0';
        line.textContent =
          s.sides[h].name +
          ' ' +
          (r ? r.score.join(' - ') : 'v') +
          ' ' +
          s.sides[a].name +
          (r ? ' / ' + r.mode + ' ' + r.goals.map((g) => g.minute + "' " + g.name + (g.ownGoal ? ' OG' : '')).join(', ') : '');
        log.append(line);
      });
      table.append(log);
    }
    button('Restore season', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.onchange = async () => {
        try {
          const file = input.files?.[0];
          if (!file) return;
          if (file.size > 5000000) throw Error('Backup too large');
          const restored = validateSave(JSON.parse(await file.text()));
          if (current && !confirm('Replace the saved season?')) return;
          await saved(() => restored);
          await refresh();
        } catch (e) {
          fail(e);
        }
      };
      input.click();
    });
  }
  /** Manager jobs: resign before a season starts, and take an offer from another club. */
  function jobs(s: Season) {
    const box = document.createElement('details');
    box.open = s.unemployed === true;
    const title = document.createElement('summary');
    title.textContent = s.unemployed ? 'Unemployed: choose a club' : 'Manager jobs';
    box.append(title);
    const row = (text: string, label: string, fn: () => Season) => {
      const p = document.createElement('p');
      p.style.cssText = 'display:flex;gap:6px;align-items:center;margin:6px 0;font-size:14px';
      const t = document.createElement('span');
      t.style.flex = '1';
      t.textContent = text;
      const b = document.createElement('button');
      b.className = 'btn';
      b.style.padding = '5px 8px';
      b.textContent = label;
      b.onclick = () => {
        if (busy || (label === 'Resign' && !confirm('Resign as manager of ' + s.sides[0].name + '?'))) return;
        saved(() => fn())
          .then(refresh)
          .catch(fail);
      };
      p.append(t, b);
      box.append(p);
    };
    if (!canMove(s)) {
      box.append('Job offers arrive between seasons, before the first fixture.');
      return box;
    }
    if (!s.unemployed) row('Leave ' + s.sides[0].name + ' and wait for offers.', 'Resign', () => resign(s));
    const offers = jobOffers(s);
    if (!offers.length) box.append('No club is offering you a job yet.');
    for (const x of offers) row(x.name + ' / squad rating ' + Math.round(clubStrength(x)), 'Take job', () => changeClub(s, x.id));
    return box;
  }
  /** The inbox: a derived news feed about the managed club, newest first. */
  function mail(s: Season) {
    const box = document.createElement('details');
    const messages = inbox(s);
    const title = document.createElement('summary');
    title.textContent = 'Inbox (' + messages.length + ')';
    box.append(title);
    if (!messages.length) box.append('Nothing yet. News arrives as the season is played.');
    for (const m of messages.slice(0, 30)) {
      const p = document.createElement('p');
      p.style.cssText = 'margin:6px 0;font-size:14px';
      p.textContent = (m.round ? 'After match ' + m.round : 'Pre-season') + ': ' + m.text;
      box.append(p);
    }
    return box;
  }
  /** Run a market action against the saved season and show its message. */
  function transact(action: (old: Season) => BidResult) {
    if (busy) return;
    let message = '';
    saved((old) => {
      const result = action(old!);
      message = result.ok ? result.message : result.reason;
      return result.ok ? result.season : old!;
    })
      .then(refresh)
      .then(() => void (document.getElementById('market-note')!.textContent = message))
      .catch(fail);
  }
  /** A rival's rating as scouted: a single number when exact, otherwise a range. */
  function ratingText(s: Season, p: Parameters<typeof scoutedRating>[1]) {
    const r = scoutedRating(s, p);
    return r.exact ? String(r.estimate) : r.low + '-' + r.high;
  }
  /** Transfer market and staff: money, deals, the best players elsewhere, our sellable players and staff upgrades. */
  function market(s: Season) {
    const box = document.createElement('details');
    box.open = marketOpen;
    box.ontoggle = () => (marketOpen = box.open);
    const title = document.createElement('summary');
    const club = s.sides[0];
    title.textContent = 'Transfers and staff / budget ' + balance(s, club.id) + 'k / deals ' + dealsDone(s, club.id) + ' of ' + MAX_DEALS;
    const note = document.createElement('p');
    note.id = 'market-note';
    note.setAttribute('role', 'status');
    box.append(title, note);
    const line = (text: string, label: string, fn: () => void, extra?: [string, () => void]) => {
      const p = document.createElement('p');
      p.style.cssText = 'display:flex;gap:6px;align-items:center;margin:6px 0;font-size:14px';
      const t = document.createElement('span');
      t.style.flex = '1';
      t.textContent = text;
      p.append(t);
      for (const [l, f] of [[label, fn], extra].filter(Boolean) as [string, () => void][]) {
        const b = document.createElement('button');
        b.className = 'btn';
        b.style.padding = '5px 8px';
        b.textContent = l;
        b.onclick = f;
        p.append(b);
      }
      box.append(p);
    };
    const staff = staffOf(s, club.id);
    for (const role of STAFF_ROLES) {
      const level = staff[role];
      const building = role === 'stadium' ? stadiumWork(s, club.id) : 0;
      const action = building ? 'Building: ' + building + ' fixtures left' : level >= MAX_STAFF_LEVEL ? 'Top level' : 'Upgrade ' + upgradeCost(level + 1) + 'k';
      line(STAFF_LABELS[role] + ' level ' + level, action, () => transact((old) => upgradeStaff(old, club.id, role)));
    }
    const heading = (text: string) => {
      const h = document.createElement('h4');
      h.textContent = text;
      h.style.margin = '10px 0 2px';
      box.append(h);
    };
    heading('Buy or loan');
    const targets = s.sides
      .slice(1)
      .flatMap((x) => squadOf(x).map((p) => ({ p, from: x.name })))
      .sort((a, b) => valueOf(b.p) - valueOf(a.p))
      .slice(0, 8);
    for (const { p, from } of targets)
      line(
        p.name + ' (' + p.role + ', ' + ratingText(s, p) + ') ' + from + ' / value ' + valueOf(p) + 'k, wage ' + wageOf(p) + 'k',
        'Buy ' + askingPrice(s, p) + 'k',
        () => transact((old) => bid(old, club.id, p.uid, askingPrice(old, p))),
        ['Loan ' + loanFee(p) + 'k', () => transact((old) => bid(old, club.id, p.uid, 0, 'loan'))],
      );
    heading('Youth academy (region rating ' + youthRating(club.id) + ' of 5)');
    const training = staffOf(s, club.id).training;
    const range = SCOUT_ERROR[Math.max(0, Math.min(5, staffOf(s, club.id).scout))];
    const ladder = youthOf(s);
    for (let band = BANDS - 1; band >= 0; band--) {
      const group = ladder.filter((y) => y.band === band);
      const p = document.createElement('p');
      p.style.cssText = 'margin:4px 0;font-size:13px';
      p.textContent =
        ageLabel(band) +
        ': ' +
        (group
          .map((y) => {
            const top = Math.min(99, y.potential + trainingBonus(training));
            return y.name + ' (' + y.role + ' ' + youthOvr(y, training) + ', potential ' + (range ? Math.max(1, top - range) + '-' + (top + range) : top) + ')';
          })
          .join(', ') || 'nobody');
      box.append(p);
    }
    heading('Contracts');
    const expiring = [...squadOf(club)]
      .filter((p) => yearsLeft(p) < MAX_YEARS)
      .sort((a, b) => yearsLeft(a) - yearsLeft(b) || valueOf(b) - valueOf(a))
      .slice(0, 5);
    for (const p of expiring)
      line(
        p.name + ' (' + p.role + ', ' + (p.ovr ?? 50) + ') / ' + yearsLeft(p) + (yearsLeft(p) === 1 ? ' season left' : ' seasons left'),
        'Renew ' + renewalCost(p) + 'k',
        () => transact((old) => renew(old, p.uid)),
      );
    const pool = freeAgents(s);
    if (pool.length) {
      heading('Free agents');
      for (const p of pool)
        line(p.name + ' (' + p.role + ', ' + (p.ovr ?? 50) + ') / wage ' + wageOf(p) + 'k', 'Sign ' + signingBonus(p) + 'k', () =>
          transact((old) => signFree(old, p.uid)),
        );
    }
    heading('Sell');
    const buyer = s.sides[1];
    for (const p of [...squadOf(club)].sort((a, b) => valueOf(a) - valueOf(b)).slice(0, 5))
      line(p.name + ' (' + p.role + ', ' + (p.ovr ?? 50) + ') / ' + askingPrice(s, p) + 'k to ' + buyer.name, 'Sell', () =>
        transact((old) => sell(old, club.id, p.uid, buyer.id)),
      );
    return box;
  }
  async function advance(all: boolean) {
    busy = true;
    actions.inert = true;
    worker = new Worker(new URL('../game/leagueWorker.ts', import.meta.url), { type: 'module' });
    try {
      let s = current!;
      do {
        message.textContent = 'Simulating fixture ' + (s.log.length + 1) + ' of 12. Close to stop after the last saved result.';
        const result = await new Promise<Result>((resolve, reject) => {
          worker!.onmessage = (e) => resolve(e.data);
          worker!.onerror = () => reject(Error('Simulation stopped'));
          worker!.postMessage({ season: s, mode: all ? 'holiday' : 'sim' });
        });
        s = (await saved((old) => record(old!, result)))!;
      } while (all && s.log.length < 12 && modal.open);
      await refresh();
    } finally {
      worker.terminate();
    }
  }
  async function begin(home: Member[], clubs: Map<string, Member[]>) {
    if (busy) return;
    try {
      const sides = [selectSide(home, format)];
      for (const pool of clubs.values()) {
        if (pool === home || pool[0][2] !== home[0][2] || pool[0][3] !== home[0][3]) continue;
        try {
          sides.push(selectSide(pool, format));
        } catch {
          continue;
        }
        if (sides.length === 4) break;
      }
      const season = createSeason(sides, format, Math.floor(Math.random() * 1e9));
      if ((await saved()) && !confirm('Replace the current season? Use Backup first to keep it.')) return;
      await saved(() => season);
      await refresh();
      modal.scrollTop = 0;
    } catch (e) {
      fail(e);
    }
  }
  void refresh().catch(fail);
  return { panel, begin };
}
