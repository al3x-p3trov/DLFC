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
 * The career shell: a full-screen dialog with a top bar (back, home, club, budget), a loading
 * screen and a stack of screens. Every screen is a {@link View}; the shell re-renders the one on
 * top whenever the saved season changes, so each screen is always up to date.
 */

import { next, ordinal, recordMatchday, standings, type Result, type Season } from '../../game/league';
import { matchdayAt, scheduleOf } from '../../game/fixtures';
import { balance, type BidResult } from '../../game/market';
import { replaceSaved, saved } from '../../game/leagueSave';
import { rollover } from '../../game/league';
import type { Member, Fixture } from '../../sim/clubs';
import { badge, esc, money } from './kit';

/** What the shell hands to every screen. */
export interface Ctx {
  /** The saved season as it is right now. */
  s: Season;
  /** Whether the screens are viewing an unsaved career before it starts. */
  preview?: boolean;
  /** Every player in the bundled database, for player profiles and recruitment. */
  players: Member[];
  /** Open a screen on top of the current one. */
  open(view: View): void;
  /** Go back to the career hub. */
  home(): void;
  /** Draw the current screen again (after a local choice such as a filter). */
  refresh(): void;
  /** Show a short message under the top bar. */
  note(text: string): void;
  /** Change the saved season, then refresh the screen. */
  edit(update: (old: Season) => Season): Promise<void>;
  /** Run a market action against the saved season and show its message. */
  deal(action: (old: Season) => BidResult): Promise<void>;
  /** Simulate the next fixture, or every remaining one (a holiday). */
  simulate(all: boolean): Promise<void>;
  /** Play the next fixture in the match engine. */
  play(): void;
  /** Start the next season after the last fixture. */
  nextSeason(): Promise<void>;
  /** Leave the career (back to the main menu). */
  leave(): void;
  /** Replace the saved season with another (restore from a backup, or a new club). */
  replace(season: Season): Promise<void>;
}

/** One career screen. */
export interface View {
  /** Shown in the top bar and as the screen's heading. */
  title: string;
  /** Draw the screen into `box` using the current context. */
  render(box: HTMLElement, ctx: Ctx): void;
}

const TIPS = [
  'A rested squad scores more: check fitness before a run of fixtures.',
  'Young players with high potential grow into your best players.',
  'Contracts run out. Renew your best players before they walk away.',
  'A bigger stadium earns more every fixture once it is built.',
  'A good physio means fewer and shorter injuries.',
  'Scouts narrow the guesswork on rivals and youth players.',
];

/** Open the career for a saved season. Resolves when the dialog closes. */
export function openCareer(
  season: Season,
  players: Member[],
  launch: (teams: Fixture, season: Season) => void,
  hub: View,
  done: () => void,
  showLast = false,
): void {
  let s = season;
  let busy = false;
  let worker: Worker | undefined;
  const stack: View[] = [hub];
  const dlg = document.createElement('dialog');
  dlg.className = 'career';
  dlg.innerHTML = `<header class="c-top"><button class="btn small" data-nav="back" aria-label="Back" hidden>Back</button><div class="c-crumb"></div><div class="c-club"></div><div class="c-money"></div><button class="btn small" data-nav="home" hidden>Home</button></header>
    <p class="c-note" role="status" hidden></p><main class="c-main"></main><div class="c-busy" hidden><p></p></div>`;
  document.body.append(dlg);
  const top = dlg.querySelector<HTMLElement>('.c-top')!;
  const crumb = dlg.querySelector<HTMLElement>('.c-crumb')!;
  const club = dlg.querySelector<HTMLElement>('.c-club')!;
  const cash = dlg.querySelector<HTMLElement>('.c-money')!;
  const noteEl = dlg.querySelector<HTMLElement>('.c-note')!;
  const main = dlg.querySelector<HTMLElement>('.c-main')!;
  const wait = dlg.querySelector<HTMLElement>('.c-busy')!;

  const note = (text: string) => {
    noteEl.textContent = text;
    noteEl.hidden = !text;
  };
  const fail = (e: unknown) => {
    busy = false;
    wait.hidden = true;
    note(String(e instanceof Error ? e.message : e));
  };
  function paint() {
    const view = stack[stack.length - 1];
    const left = main.scrollTop;
    const fixture = s.log.length;
    crumb.textContent =
      stack.length > 1
        ? stack
            .map((v) => v.title)
            .slice(1)
            .join(' / ')
        : 'Career hub';
    club.innerHTML = `${badge(s.sides[0].name, 28)}<span>${esc(s.sides[0].name)}<small>Season ${s.year} · ${s.unemployed ? 'Unemployed' : fixture >= scheduleOf(s).length ? 'Complete' : 'Matchday ' + matchdayAt(fixture, s.sides.length)}</small></span>`;
    cash.textContent = s.unemployed ? '' : s.classic ? 'Classic: unlimited' : 'Budget ' + money(balance(s, s.sides[0].id));
    top.querySelector<HTMLButtonElement>('[data-nav=back]')!.hidden = stack.length < 2;
    top.querySelector<HTMLButtonElement>('[data-nav=home]')!.hidden = stack.length < 2;
    main.replaceChildren();
    const box = document.createElement('section');
    box.className = fresh ? 'c-view enter' : 'c-view';
    fresh = false;
    main.append(box);
    view.render(box, ctx());
    main.scrollTop = left;
  }
  let fresh = false;
  const ctx = (): Ctx => ({
    s,
    players,
    open(v) {
      fresh = true;
      stack.push(v);
      note('');
      paint();
      main.scrollTop = 0;
    },
    home() {
      fresh = true;
      stack.length = 1;
      note('');
      paint();
      main.scrollTop = 0;
    },
    note,
    refresh: paint,
    async edit(update) {
      if (busy) return;
      try {
        s = (await saved((old) => update(old!)))!;
        paint();
      } catch (e) {
        fail(e);
      }
    },
    async deal(action) {
      if (busy) return;
      let message = '';
      try {
        s = (await saved((old) => {
          const r = action(old!);
          message = r.ok ? r.message : r.reason;
          return r.ok ? r.season : old!;
        }))!;
        paint();
        note(message);
      } catch (e) {
        fail(e);
      }
    },
    async simulate(all) {
      if (busy) return;
      busy = true;
      wait.hidden = false;
      worker = new Worker(new URL('../../game/leagueWorker.ts', import.meta.url), { type: 'module' });
      try {
        let primary = s.log.length;
        do {
          wait.querySelector('p')!.textContent = 'Simulating matchday ' + matchdayAt(s.log.length, s.sides.length) + '…';
          const result = await new Promise<Result>((resolve, reject) => {
            worker!.onmessage = (e) => resolve(e.data);
            worker!.onerror = () => reject(Error('Simulation stopped'));
            worker!.postMessage({ season: s, mode: all ? 'holiday' : 'sim' });
          });
          primary = result.index;
          s = (await saved((old) => recordMatchday(old!, result)))!;
        } while (all && s.log.length < scheduleOf(s).length && dlg.open);
        busy = false;
        wait.hidden = true;
        if (all) ctxHome();
        else {
          animate = primary;
          ctxOpen(resultOf(primary));
        }
      } catch (e) {
        fail(e);
      } finally {
        worker.terminate();
        worker = undefined;
      }
    },
    play() {
      if (busy || s.log.length >= scheduleOf(s).length) return;
      const f = next(s);
      const keep = s;
      dlg.close();
      launch(f.teams, keep);
    },
    async nextSeason() {
      if (busy) return;
      try {
        s = (await saved((old) => rollover(old!)))!;
        stack.length = 1;
        note('A new season begins.');
        paint();
      } catch (e) {
        fail(e);
      }
    },
    leave() {
      dlg.close();
    },
    async replace(season) {
      s = await replaceSaved(season);
      stack.length = 1;
      paint();
    },
  });
  const ctxHome = () => ctx().home();
  const ctxOpen = (v: View) => ctx().open(v);
  /** The screen showing one finished fixture. */
  let animate = -1;
  const resultOf = (index: number): View => ({
    title: 'Result',
    render: (box, c) => resultScreen(box, c, index, animate === index),
  });

  top.onclick = (e) => {
    const t = (e.target as Element).closest<HTMLElement>('[data-nav]');
    if (!t) return;
    if (t.dataset.nav === 'back') {
      stack.pop();
      note('');
      paint();
    } else ctxHome();
  };
  dlg.addEventListener('close', () => {
    worker?.terminate();
    dlg.remove();
    done();
  });
  dlg.showModal();
  // Loading screen first: a short bar and a tip, then the hub.
  main.innerHTML = `<section class="c-loading">${badge(s.sides[0].name, 96)}<h2>${esc(s.sides[0].name)}</h2><p>Season ${s.year}</p><div class="load-bar"><i></i></div><p class="tip">${esc(TIPS[s.seed % TIPS.length])}</p></section>`;
  const fast = matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(
    () => {
      if (!dlg.open) return;
      // Coming back from a played match: open on its result.
      if (showLast && s.log.length) {
        const played = s.log.filter((r) => r.mode === 'play').at(-1);
        animate = played?.index ?? s.log.length - 1;
        stack.push(resultOf(animate));
      }
      paint();
    },
    fast ? 150 : 1300,
  );
}

/** The result screen of one fixture: score, scorers and how the table moved. */
export function resultScreen(box: HTMLElement, c: Ctx, index: number, animate = false): void {
  const r = c.s.log[index];
  if (!r) {
    box.textContent = 'No result yet.';
    return;
  }
  const [h, a] = scheduleOf(c.s)[r.index];
  const sides = c.s.sides;
  const scorers = (team: number) =>
    r.goals
      .filter((g) => g.team === team)
      .map((g) => `<li data-m="${g.minute}">${g.minute}' ${esc(g.name)}${g.ownGoal ? ' (og)' : ''}</li>`)
      .join('');
  const table = standings(c.s);
  const mine = table.findIndex((t) => t.i === 0);
  box.innerHTML = `<div class="result"><p class="eyebrow">Full time · ${r.mode === 'play' ? 'played' : 'simulated'}</p>
    <div class="rs-board"><div class="rs-team">${badge(sides[h].name, 64)}<b>${esc(sides[h].name)}</b></div><div class="rs-score"><span data-s="0">${r.score[0]}</span><i>–</i><span data-s="1">${r.score[1]}</span></div><div class="rs-team">${badge(sides[a].name, 64)}<b>${esc(sides[a].name)}</b></div></div>
    <div class="rs-scorers"><ul>${scorers(0) || '<li class="dim">No goals</li>'}</ul><ul>${scorers(1) || '<li class="dim">No goals</li>'}</ul></div>
    <p class="clock" aria-hidden="true"></p>
    <p class="dim">You are ${ordinal(mine + 1)} in the table.</p>
    <p><button class="btn primary" data-go>Continue</button></p></div>`;
  box.querySelector<HTMLButtonElement>('[data-go]')!.onclick = () => c.home();
  if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // Replay the match: the clock runs to full time and each goal appears at its minute.
    const lines = [...box.querySelectorAll<HTMLElement>('.rs-scorers li[data-m]')];
    const clock = box.querySelector<HTMLElement>('.clock')!;
    const score = [...box.querySelectorAll<HTMLElement>('[data-s]')];
    const goals = r.goals.map((g) => ({ ...g }));
    lines.forEach((l) => (l.style.visibility = 'hidden'));
    score.forEach((x) => (x.textContent = '0'));
    let minute = 0;
    const timer = setInterval(() => {
      minute += 1;
      if (!box.isConnected || minute > 90) {
        clearInterval(timer);
        lines.forEach((l) => (l.style.visibility = ''));
        score.forEach((x, i) => (x.textContent = String(r.score[i])));
        clock.textContent = '';
        return;
      }
      clock.textContent = minute + "'";
      for (const l of lines) if (Number(l.dataset.m) <= minute) l.style.visibility = '';
      score.forEach((x, i) => (x.textContent = String(goals.filter((g) => g.team === i && g.minute <= minute).length)));
    }, 28);
  }
}
