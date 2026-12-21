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
 * It is a preview. The state lives only in memory (reloading starts again) and the four-club
 * season you manage is separate; saving a whole-world career comes later. The two real
 * divisions come from the imported roster and the two below them are invented, see
 * {@link withGeneratedTiers}.
 */

import { worldSeason, type WorldSeason } from '../game/cups';
import { nationalTeams, tournament } from '../game/internationals';
import { buildPyramids, withGeneratedTiers, type Pyramid } from '../game/pyramid';
import type { Member } from '../sim/clubs';

/** Build the viewer for a roster. Returns a `<details>` element to append to a panel. */
export function pyramidPanel(players: Member[]): HTMLElement {
  const box = document.createElement('details');
  const title = document.createElement('summary');
  title.textContent = 'National leagues preview';
  const { pyramids } = buildPyramids(players);
  // The whole world is played together, because the continental cup needs every country's qualifiers.
  let world: Pyramid[] = pyramids.map((p) => withGeneratedTiers(p, 1));
  let year = 1;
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
  note.textContent = 'A preview: nothing here is saved. The tables use a club-strength model; real matches are only played in your own season.';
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
  box.append(title, note, pick, play, out, cup, intl);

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
        : 'Starting divisions. Press the button to play a season.';
    out.append(head);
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
    year++;
    show();
  };
  play.textContent = 'Play next season for every country';
  show();
  return box;
}
