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
 * The national leagues viewer: pick a country, then play its seasons one after another to see
 * the tables, the champion, continental places and who goes up and down.
 *
 * The whole world is saved on the device after every season ({@link saveWorld}); the four-club
 * season you manage is separate. The two real
 * divisions come from the imported roster and the two below them are invented, see
 * {@link withGeneratedTiers}.
 */

import { worldSeason, type WorldSeason } from '../game/cups';
import { autoPick, candidates, managedTournament, nationalTeams, SQUAD_SIZE, squadProblem, tournament } from '../game/internationals';
import { clearWorld, honours, loadWorld, saveWorld, type YearRecord } from '../game/worldSave';
import { buildPyramids, withGeneratedTiers, type Pyramid } from '../game/pyramid';
import type { Member } from '../sim/clubs';

/** Build the viewer for a roster. Returns a `<details>` element to append to a panel. */
export function pyramidPanel(players: Member[]): HTMLElement {
  const box = document.createElement('details');
  const title = document.createElement('summary');
  title.textContent = 'National leagues preview';
  const { pyramids } = buildPyramids(players);
  // The whole world is played together, because the continental cup needs every country's qualifiers.
  const fresh = (): Pyramid[] => pyramids.map((p) => withGeneratedTiers(p, 1));
  // A saved career carries on where it stopped; its pyramids are the authority over the roster's.
  const saved = loadWorld();
  let world: Pyramid[] = saved?.pyramids ?? fresh();
  let year = saved?.year ?? 1;
  let history: YearRecord[] = saved?.history ?? [];
  let last: WorldSeason | undefined;
  const pick = document.createElement('select');
  pick.style.cssText = 'width:100%;margin:8px 0;padding:10px;font:inherit;color:#102234;background:white';
  for (const p of pyramids) pick.add(new Option(p.country + ' (' + p.divisions.length + ' real divisions)', p.country));
  const play = document.createElement('button');
  play.className = 'btn';
  play.textContent = 'Play next season';
  const out = document.createElement('div');
  const note = document.createElement('p');
  note.style.fontSize = '14px';
  note.textContent =
    'Your league world is saved on this device after every season. The tables use a club-strength model; real matches are only played in your own season.';
  const reset = document.createElement('button');
  reset.className = 'btn';
  reset.textContent = 'Start the world again';
  const cup = document.createElement('button');
  cup.className = 'btn';
  cup.textContent = 'Play an international tournament';
  const intl = document.createElement('div');
  let edition = 0;
  cup.onclick = () => {
    const t = tournament(nationalTeams(players), ++edition);
    intl.replaceChildren();
    const head = document.createElement('p');
    head.textContent =
      'Tournament ' + edition + ': winners ' + t.winner + '. Knockout: ' + t.qualified.join(', ') + ". Nations are the best players of each country's clubs.";
    intl.append(head);
    for (const g of t.groups) {
      const line = document.createElement('p');
      line.style.fontSize = '14px';
      line.textContent = g.name + ': ' + g.table.map((r) => r.name + ' ' + r.pts).join(', ');
      intl.append(line);
    }
  };
  const manage = document.createElement('details');
  const manageTitle = document.createElement('summary');
  manageTitle.textContent = 'Manage a national team';
  const country = document.createElement('select');
  country.style.cssText = pick.style.cssText;
  const nations = nationalTeams(players);
  for (const n of nations) country.add(new Option(n.name + ' (' + Math.round(n.strength) + ')', n.name));
  const squadBox = document.createElement('div');
  const managed = document.createElement('p');
  const go = document.createElement('button');
  go.className = 'btn';
  go.textContent = 'Play the tournament with this squad';
  let pool = candidates(players, country.value);
  const checks = new Map<string, HTMLInputElement>();
  const picked = () => [...checks].filter(([, c]) => c.checked).map(([uid]) => uid);
  const count = document.createElement('p');
  function drawSquad() {
    pool = candidates(players, country.value);
    const auto = new Set(autoPick(pool));
    checks.clear();
    squadBox.replaceChildren();
    for (const c of pool) {
      const label = document.createElement('label');
      label.style.cssText = 'display:flex;gap:8px;align-items:center;margin:4px 0;font-size:14px';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = auto.has(c.uid);
      box.onchange = tally;
      checks.set(c.uid, box);
      label.append(box, c.name + ' (' + c.position + ', ' + c.club + ') ' + c.rating);
      squadBox.append(label);
    }
    tally();
  }
  function tally() {
    const problem = squadProblem(picked(), pool);
    count.textContent = picked().length + ' of ' + SQUAD_SIZE + ' picked' + (problem ? '. ' + problem : '.');
    go.disabled = Boolean(problem);
  }
  let managedEdition = 0;
  go.onclick = () => {
    const r = managedTournament(nations, country.value, picked(), pool, 1000 + ++managedEdition);
    managed.textContent =
      country.value + ': ' + (r.stage === 'champions' ? 'champions!' : 'went out at the ' + r.stage + '.') + ' Winners: ' + r.tournament.winner + '.';
  };
  country.onchange = drawSquad;
  manage.append(manageTitle, country, count, squadBox, go, managed);
  drawSquad();
  box.append(title, note, pick, play, reset, out, cup, intl, manage);

  /** The headline for a saved year when the full tables were not kept. */
  function lastKnown(country: string): string | undefined {
    const h = history.at(-1);
    const c = h?.countries.find((x) => x.country === country);
    return h && c
      ? 'Season ' + h.year + ': league champions ' + c.champion + '. Cup winners ' + c.cup + '. Continental cup winners: ' + h.continental + '.'
      : undefined;
  }
  function show() {
    const country = pick.value;
    const pyramid = world.find((p) => p.country === country);
    if (!pyramid) return;
    const played = last?.countries.find((c) => c.season.country === country);
    const seasonResult = played?.season;
    out.replaceChildren();
    const head = document.createElement('p');
    head.textContent =
      last && played && seasonResult
        ? 'Season ' +
          (year - 1) +
          ': league champions ' +
          seasonResult.champion +
          '. Cup winners ' +
          last.names[played.cup.winner] +
          '. Continental places: ' +
          seasonResult.continental.join(', ') +
          '. Continental cup winners: ' +
          last.names[last.continental.winner] +
          '.'
        : (lastKnown(country) ?? 'Starting divisions. Press the button to play a season.');
    out.append(head);
    if (last?.leaguePhase.length) {
      const phase = document.createElement('details');
      const label = document.createElement('summary');
      label.textContent = 'Continental league phase';
      phase.append(label);
      for (const g of last.leaguePhase) {
        const line = document.createElement('p');
        line.style.cssText = 'font-size:14px;margin:6px 0';
        line.textContent = g.name + ': ' + g.table.map((r) => r.name + ' ' + r.pts).join(', ');
        phase.append(line);
      }
      out.append(phase);
    }
    pyramid.divisions.forEach((d) => {
      const section = document.createElement('details');
      const name = document.createElement('summary');
      name.textContent =
        'Tier ' +
        d.tier +
        ': ' +
        d.name +
        (d.tier > (pyramids.find((p) => p.country === country)?.divisions.length ?? 2) ? ' (invented league)' : '') +
        ' / ' +
        d.clubs.length +
        ' clubs';
      section.append(name);
      const table = seasonResult?.tables[d.name];
      const grid = document.createElement('table');
      grid.style.cssText = 'width:100%;font-size:13px;text-align:right';
      const row = (cells: (string | number)[]) => {
        const tr = grid.insertRow();
        for (const c of cells) tr.insertCell().textContent = String(c);
        tr.cells[0].style.textAlign = 'left';
      };
      if (table) {
        row(['Club', 'P', 'W', 'D', 'L', 'GD', 'Pts']);
        for (const r of table) row([r.name, r.p, r.w, r.d, r.l, r.gf - r.ga, r.pts]);
      } else for (const c of d.clubs) row([c.name, Math.round(c.strength)]);
      section.append(grid);
      out.append(section);
    });
    if (seasonResult) {
      const moves = document.createElement('p');
      moves.style.fontSize = '14px';
      moves.textContent =
        'Promoted: ' +
        (seasonResult.promoted.map((m) => m.club + ' to tier ' + m.to).join(', ') || 'none') +
        '. Relegated: ' +
        (seasonResult.relegated.map((m) => m.club + ' to tier ' + m.to).join(', ') || 'none') +
        '.';
      out.append(moves);
    }
  }
  pick.onchange = show;
  play.onclick = () => {
    const result = worldSeason(world, year);
    world = result.pyramids;
    last = result.result;
    history = [...history, honours(year, result.result)];
    year++;
    saveWorld({ version: 1, year, pyramids: world, history });
    show();
  };
  reset.onclick = () => {
    if (!confirm('Start the league world again from season 1? Your saved league world will be lost.')) return;
    clearWorld();
    world = fresh();
    year = 1;
    history = [];
    last = undefined;
    show();
  };
  play.textContent = 'Play next season for every country';
  show();
  return box;
}
