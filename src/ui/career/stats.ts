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
 * Statistics screens: the stats menu, team stats, your players, league leaders, records and a
 * two-player comparison. All numbers come from `game/stats.ts`, recomputed from the results log.
 */

import { compare, leaders, playerLines, records, teamLines, type PlayerLine } from '../../game/stats';
import { badge, esc, formOf, Page, pips, roleGroup } from './kit';
import { standings, type Season } from '../../game/league';
import { matchdayAt, scheduleOf } from '../../game/fixtures';
import { calendarOf, currentWeek } from '../../game/calendar';
import { playerView } from './player';
import { teamCard, type CardDeal } from '../../game/teamCard';
import type { Ctx, View } from './shell';

/** The Statistics menu. */
export const statsView: View = {
  title: 'Statistics',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `<div class="tiles three">
        ${p.tile('League table', 'Standings and form', () => c.open(tableView))}
        ${p.tile('Fixtures and results', 'Scores and scorers', () => c.open(fixturesView))}
        ${p.tile('Calendar', 'Matchday schedule', () => c.open(calendarView))}
        ${p.tile('Team stats', 'Every club, side by side', () => c.open(teamStatsView))}
        ${p.tile('Your players', 'Appearances, goals and cards', () => c.open(squadStatsView))}
        ${p.tile('League leaders', 'Scorers, minutes and discipline', () => c.open(leadersView))}
        ${p.tile('Records', 'Biggest wins and best runs', () => c.open(recordsView))}
        ${p.tile('Compare players', 'Two players head to head', () => c.open(compareView))}
      </div>`,
    );
  },
};

/** The full league table with form dots. */
export function tableHtml(s: Season): string {
  const schedule = scheduleOf(s);
  const rows = standings(s)
    .map((t, i) => {
      const form = formOf(s, t.i, schedule)
        .map((x) => `<i class="form ${x}">${x}</i>`)
        .join('');
      return `<tr data-team="${t.i}" class="${t.i === 0 ? 'me' : ''}${i === 0 && s.log.length >= schedule.length ? ' champ' : ''}"><td>${i + 1}</td><td class="club">${badge(t.name, 24)} ${esc(t.name)}</td><td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.gf - t.ga}</td><td><b>${t.pts}</b></td><td>${form}</td></tr>`;
    })
    .join('');
  return `<table class="league"><thead><tr><th></th><th>Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th><th>Form</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** The full league table with form dots. */
export const tableView: View = {
  title: 'League table',
  render(box, c) {
    box.innerHTML = tableHtml(c.s);
    box.onclick = (e) => {
      const row = (e.target as Element).closest<HTMLElement>('tr[data-team]');
      if (row) showTeamCard(box, c.s, Number(row.dataset.team));
    };
  },
};

/** Open the pop-up card of a club on top of the screen. */
export function showTeamCard(host: HTMLElement, s: Season, i: number): void {
  host.querySelector('.team-pop')?.remove();
  const t = teamCard(s, i);
  const deal = (d: CardDeal) => `<li><b>${esc(d.name)}</b> <span class="dim">${d.kind === 'loan' ? 'loan · ' : ''}${esc(d.other)}</span></li>`;
  const pop = document.createElement('div');
  pop.className = 'team-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', t.name);
  pop.innerHTML = `<div class="team-card">
    <button class="team-close" aria-label="Close">×</button>
    <header>${badge(t.name, 56)}<div><h3>${esc(t.name)}</h3><p class="dim">${t.position}${['th', 'st', 'nd', 'rd'][t.position % 10 > 3 || Math.floor(t.position / 10) === 1 ? 0 : t.position % 10]} · ${t.points} pts · GD ${t.gd > 0 ? '+' : ''}${t.gd}</p></div></header>
    <div class="form-row">${t.results.map((r) => `<span class="res ${r.result}" title="${r.home ? 'v' : '@'} ${esc(r.opponent)}">${r.score[0]}-${r.score[1]}</span>`).join('') || '<span class="dim">No games yet</span>'}</div>
    ${t.lineup.length ? `<h4>Last line-up${t.lastOpponent ? ' v ' + esc(t.lastOpponent) : ''}</h4><ul class="xi">${t.lineup.map((p) => `<li><span class="role-label role-${roleGroup(p.role)}">${esc(p.role)}</span><b>${esc(p.name)}</b><i class="ovr">${p.ovr}</i>${p.red ? '<em class="card red"></em>' : p.yellow ? '<em class="card yellow"></em>' : ''}</li>`).join('')}</ul>` : ''}
    <div class="cols">
      <div><h4>Signed</h4><ul>${t.signings.map(deal).join('') || '<li class="dim">None</li>'}</ul></div>
      <div><h4>Sold</h4><ul>${t.sales.map(deal).join('') || '<li class="dim">None</li>'}</ul></div>
      <div><h4>Top scorers</h4><ul>${t.scorers.map((x) => `<li><b>${esc(x.name)}</b> <span class="dim">${x.goals}</span></li>`).join('') || '<li class="dim">None</li>'}</ul></div>
    </div>
  </div>`;
  const close = () => pop.remove();
  pop.onclick = (e) => {
    if (e.target === pop || (e.target as Element).closest('.team-close')) close();
  };
  pop.onkeydown = (e) => e.key === 'Escape' && (e.stopPropagation(), close());
  host.append(pop);
  pop.querySelector<HTMLElement>('.team-close')!.focus();
}

/** Every league fixture: played ones show the score and scorers. */
export const fixturesView: View = {
  title: 'Fixtures and results',
  render(box, c) {
    const s = c.s;
    box.innerHTML = `<ul class="fixtures">${scheduleOf(s)
      .map(([h, a], i) => {
        const r = s.log[i];
        const scorers = r ? r.goals.map((g) => g.minute + "' " + esc(g.name) + (g.ownGoal ? ' (og)' : '')).join(', ') : '';
        return `<li class="${r ? 'done' : ''}"><small>Matchday ${matchdayAt(i, s.sides.length)}</small><div class="line"><span>${esc(s.sides[h].name)}</span><b>${r ? r.score[0] + ' – ' + r.score[1] : 'v'}</b><span>${esc(s.sides[a].name)}</span></div>${scorers ? `<small class="dim">${scorers}</small>` : ''}</li>`;
      })
      .join('')}</ul>`;
  },
};

/** Match dates, training days and transfer windows for every week of the season. */
export const calendarView: View = {
  title: 'Calendar',
  render(box, c) {
    const s = c.s;
    const current = currentWeek(s).number;
    const date = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
    const weeks = calendarOf(s).map((week) => {
      const matches = week.fixtures.map(([h, a], i) => {
        const result = s.log[week.firstFixture + i];
        return `<li><span>${esc(s.sides[h].name)} v ${esc(s.sides[a].name)}</span><b>${result ? result.score.join(' – ') : 'Upcoming'}</b></li>`;
      });
      const complete = s.log.length >= week.firstFixture + week.fixtures.length;
      const when = complete ? 'Complete' : week.number === current ? 'Current week' : 'Upcoming';
      const window = week.window ? (week.window === 'summer' ? 'Summer' : 'Winter') + ' transfer window' : 'Transfer window closed';
      const training = week.trainingDays.map((time) => date.format(time)).join(' · ');
      return `<div class="card calendar-week${week.number === current && !complete ? ' current' : ''}"><p class="eyebrow">${when}</p><h4>Week ${week.number} · Matchday ${week.matchday}</h4><p><b>${date.format(week.saturday)}</b> · ${window}</p><p class="dim">Training: ${training}</p><ul class="rows">${matches.join('')}</ul></div>`;
    });
    box.innerHTML = `<div class="cards two">${weeks.join('')}</div>`;
  },
};

/** Every club's season in one table. */
export const teamStatsView: View = {
  title: 'Team stats',
  render(box, c) {
    const rows = teamLines(c.s);
    const p = new Page();
    p.mount(
      box,
      `<div class="scroll-x"><table class="grid"><thead><tr><th>Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>CS</th><th>0 GF</th><th>YC</th><th>RC</th><th>Unbeaten</th><th>Form</th></tr></thead><tbody>${rows
        .map(
          (r) =>
            `<tr class="${r.side === 0 ? 'me' : ''}"><td>${badge(r.name, 22)} ${esc(r.name)}</td><td>${r.played}</td><td>${r.won}</td><td>${r.drawn}</td><td>${r.lost}</td><td>${r.gf}</td><td>${r.ga}</td><td>${r.cleanSheets}</td><td>${r.failedToScore}</td><td>${r.yellows}</td><td>${r.reds}</td><td>${r.unbeaten}</td><td>${r.form.map((f) => `<span class="form ${f}">${f}</span>`).join('')}</td></tr>`,
        )
        .join('')}</tbody></table></div><p class="dim">CS: clean sheets. 0 GF: matches without scoring. YC and RC: yellow and red cards.</p>`,
    );
  },
};

/** The player table; names open the player screen. */
function playerTable(c: Ctx, p: Page, lines: PlayerLine[]): string {
  return `<div class="scroll-x"><table class="grid"><thead><tr><th>Player</th><th>Pos</th><th>OVR</th><th>Apps</th><th>Min</th><th>Goals</th><th>YC</th><th>RC</th></tr></thead><tbody>${lines
    .map(
      (l) =>
        `<tr ${p.open(() => c.open(playerView(l.uid)))}><td>${esc(l.name)}</td><td class="role-label role-${roleGroup(l.role)}">${esc(l.role)}</td><td>${l.ovr}</td><td>${l.apps}</td><td>${l.minutes}</td><td>${l.goals}</td><td>${l.yellows}</td><td>${l.reds}</td></tr>`,
    )
    .join('')}</tbody></table></div>`;
}

/** Your own squad, best performers first. */
export const squadStatsView: View = {
  title: 'Your players',
  render(box, c) {
    const p = new Page();
    const mine = playerLines(c.s)
      .filter((l) => l.club === c.s.sides[0].name)
      .sort((a, b) => b.goals - a.goals || b.minutes - a.minutes || b.ovr - a.ovr);
    p.mount(box, playerTable(c, p, mine) + '<p class="dim">Tap a player to open his screen.</p>');
  },
};

/** The league leaders in four categories. */
export const leadersView: View = {
  title: 'League leaders',
  render(box, c) {
    const p = new Page();
    const l = leaders(c.s, 5);
    const list = (title: string, rows: PlayerLine[], value: (x: PlayerLine) => string) =>
      `<div class="card"><h4>${title}</h4>${
        rows.length
          ? `<ol class="leaders">${rows.map((x) => `<li ${p.open(() => c.open(playerView(x.uid)))}>${badge(x.club, 20)}<span>${esc(x.name)} <small class="dim">${esc(x.club)}</small></span><b>${value(x)}</b></li>`).join('')}</ol>`
          : '<p class="dim">Nobody yet.</p>'
      }</div>`;
    p.mount(
      box,
      `<div class="cards two">${list('Top scorers', l.goals, (x) => String(x.goals))}${list('Most minutes', l.minutes, (x) => String(x.minutes))}${list('Most appearances', l.apps, (x) => String(x.apps))}${list('Discipline', l.cards, (x) => `${x.yellows}Y ${x.reds}R`)}</div>`,
    );
  },
};

/** League records so far. */
export const recordsView: View = {
  title: 'Records',
  render(box, c) {
    const r = records(c.s);
    box.innerHTML = r.length
      ? `<div class="cards two">${r.map((x) => `<div class="card"><h4>${esc(x.title)}</h4><p>${esc(x.text)}</p></div>`).join('')}</div>`
      : '<p class="dim">Records appear after the first match.</p>';
  },
};

let left = '';
let right = '';

/** Two players side by side. */
export const compareView: View = {
  title: 'Compare players',
  render(box, c) {
    const p = new Page();
    const all = playerLines(c.s).sort((a, b) => a.club.localeCompare(b.club) || b.ovr - a.ovr);
    if (all.length < 2) {
      box.textContent = 'Not enough players.';
      return;
    }
    if (!all.some((x) => x.uid === left)) left = all[0].uid;
    if (!all.some((x) => x.uid === right)) right = all[Math.min(all.length - 1, 15)].uid;
    const options: [string, string][] = all.map((x) => [x.uid, `${x.name} (${x.club}, ${x.role} ${x.ovr})`]);
    const rows = compare(c.s, left, right) ?? [];
    const a = all.find((x) => x.uid === left)!;
    const b = all.find((x) => x.uid === right)!;
    p.mount(
      box,
      `<div class="cmp-pick">${p.select('Player one', options, left, (v) => {
        left = v;
        c.refresh();
      })}${p.select('Player two', options, right, (v) => {
        right = v;
        c.refresh();
      })}</div>
      <div class="cmp"><div class="cmp-h"><b>${esc(a.name)}</b><small>${esc(a.club)}</small></div><div></div><div class="cmp-h"><b>${esc(b.name)}</b><small>${esc(b.club)}</small></div>${rows
        .map(
          (r) =>
            `<span class="${r.better === 0 ? 'win' : ''}">${r.values[0]}</span><em>${esc(r.label)}</em><span class="${r.better === 1 ? 'win' : ''}">${r.values[1]}</span>`,
        )
        .join('')}</div>
      <p class="actions">${p.btn('Open ' + a.name, () => c.open(playerView(left)))}${p.btn('Open ' + b.name, () => c.open(playerView(right)))}</p>`,
    );
    void pips;
  },
};
