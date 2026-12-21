/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { pyramidPanel } from './pyramidPanel';
import { leaguePanel, type Launch } from './leaguePanel';
import type { MatchFormat } from '../sim/config';
import { fixture, RosterStore, type Member as Player } from '../sim/clubs';
const store = new RosterStore();
export function showRoster(format: MatchFormat, start: Launch) {
  const modal = document.createElement('dialog');
  modal.style.cssText =
    'margin:auto;width:min(620px,94vw);max-height:85dvh;background:#102234;color:white;border:1px solid #477582;border-radius:16px;padding:20px;overflow:auto;pointer-events:auto;font:16px system-ui';
  modal.innerHTML = `<form method="dialog"><button class="btn" style="float:right">Close</button></form>
 <h2>Club squads</h2><p style="margin:12px 0">Choose players.json from Downloads / INFO / Combined / DreamFC-V2. Choose your club and opponent. Starting a season saves four squads locally in this browser.</p>
 <input type="file" accept=".json" style="max-width:100%"><p role="status"></p><section></section>`;
  document.body.append(modal);
  modal.onclose = () => modal.remove();
  modal.showModal();
  const file = modal.querySelector('input')!;
  const status = modal.querySelector('p[role]')!;
  const section = modal.querySelector('section')!;
  const league = leaguePanel(modal, format, start);
  modal.querySelector('h2')!.after(league.panel);
  function render() {
    const roster = store.current;
    if (!roster) return;
    const { players, attributes } = roster;
    const clubs = new Map<string, Player[]>();
    for (const p of players) {
      const key = p.slice(2, 5).join(' / ');
      if (!clubs.has(key)) clubs.set(key, []);
      clubs.get(key)!.push(p);
    }
    status.textContent = players.length.toLocaleString() + ' players in ' + clubs.size + ' squads';
    const pick = document.createElement('select');
    pick.style.cssText = 'width:100%;margin:12px 0;padding:10px;font:inherit;color:#102234;background:white';
    for (const key of [...clubs.keys()].sort()) pick.add(new Option(key, key));
    const list = document.createElement('div');
    const away = pick.cloneNode(true) as HTMLSelectElement;
    away.selectedIndex = 1;
    const play = document.createElement('button');
    play.className = 'btn primary';
    play.textContent = 'Play ' + format;
    const note = document.createElement('p');
    const home = document.createElement('label');
    home.textContent = 'Your club';
    home.append(pick);
    const opponent = document.createElement('label');
    opponent.textContent = 'Opponent';
    opponent.append(away);
    const update = () => {
      play.disabled = true;
      play.onclick = null;
      try {
        const pair = fixture(clubs.get(pick.value) ?? [], clubs.get(away.value) ?? [], format);
        note.textContent = pair.map((s) => s.name + ' (' + s.starters.length + ')').join(' v ');
        play.disabled = false;
        play.onclick = () => {
          modal.close();
          start(pair);
        };
      } catch (error) {
        note.textContent = String(error);
      }
    };
    away.onchange = update;
    const season = document.createElement('button');
    season.className = 'btn';
    season.textContent = 'Start four-club season';
    season.onclick = () => void league.begin(clubs.get(pick.value)!, clubs);
    section.replaceChildren(home, season, opponent, play, note, pyramidPanel(players), list);
    pick.onchange = () => {
      update();
      list.replaceChildren();
      for (const p of clubs.get(pick.value) ?? []) {
        const item = document.createElement('details');
        const name = document.createElement('summary');
        name.style.cssText = 'padding:9px 0;border-top:1px solid #355165;cursor:pointer';
        name.textContent = p[5] + '   ' + p[1];
        const fc = roster.fc?.[p[0]];
        if (fc) name.textContent += '  /  ' + fc[0] + ' OVR';
        const stats = document.createElement('div');
        if (fc) {
          const row = document.createElement('p');
          row.textContent = ['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY'].map((k, i) => k + ' ' + fc[i + 1]).join(' / ');
          stats.append(row);
        }
        stats.style.cssText = 'columns:190px;font-size:14px;line-height:1.6;color:#9be5da';
        attributes.forEach((a, i) => {
          const line = document.createElement('div');
          line.textContent = a + ' ' + p[6][i];
          stats.append(line);
        });
        const position = document.createElement('p');
        position.textContent =
          roster.positions
            .map((label, i) => (p[7][i] >= 10 ? label + ' ' + p[7][i] : ''))
            .filter(Boolean)
            .join(' / ') + (p[8][4] === 'true' ? ' (loan)' : '');
        item.append(name, position, stats);
        list.append(item);
      }
    };
    pick.dispatchEvent(new Event('change'));
  }
  file.onchange = async () => {
    const selected = file.files?.[0];
    if (!selected) return;
    try {
      if (selected.size > 30000000) throw Error();
      store.load(await selected.text());
      render();
    } catch {
      status.textContent = 'Invalid roster. Choose a Dream FC V2 players.json file.';
    }
  };
  render();
}
