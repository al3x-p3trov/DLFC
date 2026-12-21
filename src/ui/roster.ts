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
 * The two screens that use the bundled player database: the squad browser (Play → Squads: look at
 * any club, or start a friendly between two) and the career screen (pick a club, run its seasons).
 * Both load `data/players.json` on first use, with no file to choose.
 */

import type { Launch } from './leaguePanel';
import { saved } from '../game/leagueSave';
import type { Season } from '../game/league';
import { openCareer } from './career/shell';
import { hubView } from './career/hub';
import { startCareer } from './career/start';
import { cleanShort, createdLeague, generatedLeague, type Tier } from '../game/generate';
import { badge, esc } from './career/kit';
import { loadLogos } from './logos';
import type { MatchFormat } from '../sim/config';
import { fixture, type Member as Player, type Roster } from '../sim/clubs';
import { loadRoster } from '../game/rosterData';

type Clubs = Map<string, Player[]>;

/** Group players by "country / league / club", the key the club pickers use. */
export function groupClubs(players: Player[]): Clubs {
  const clubs: Clubs = new Map();
  for (const p of players) {
    const key = p.slice(2, 5).join(' / ');
    if (!clubs.has(key)) clubs.set(key, []);
    clubs.get(key)!.push(p);
  }
  return clubs;
}

/** Open a styled dialog with a title, a status line and a body; the roster loads into it. */
function openDialog(title: string, intro: string, onRoster: (roster: Roster, body: HTMLElement, modal: HTMLDialogElement) => void): HTMLDialogElement {
  const modal = document.createElement('dialog');
  modal.className = 'dlg';
  modal.innerHTML = `<form method="dialog" class="dlg-head"><h2></h2><button class="btn small" aria-label="Close">Close</button></form>
    <p class="dlg-intro"></p><p role="status" class="dlg-status">Loading the player database…</p><div class="dlg-body"></div>`;
  modal.querySelector('h2')!.textContent = title;
  modal.querySelector('.dlg-intro')!.textContent = intro;
  document.body.append(modal);
  modal.onclose = () => modal.remove();
  modal.showModal();
  const status = modal.querySelector<HTMLElement>('.dlg-status')!;
  const body = modal.querySelector<HTMLElement>('.dlg-body')!;
  loadRoster().then(
    (roster) => {
      status.textContent = '';
      onRoster(roster, body, modal);
    },
    (e) => {
      status.textContent = String(e instanceof Error ? e.message : e) + ' Check your connection and reopen this screen.';
    },
  );
  return modal;
}

const labelled = (text: string, control: HTMLElement): HTMLLabelElement => {
  const l = document.createElement('label');
  l.className = 'dlg-field';
  const span = document.createElement('span');
  span.textContent = text;
  l.append(span, control);
  return l;
};

function select(options: string[], value?: string): HTMLSelectElement {
  const s = document.createElement('select');
  s.className = 'dlg-select';
  for (const o of options) s.add(new Option(o, o));
  if (value && options.includes(value)) s.value = value;
  return s;
}

/** Country → league → club pickers over the roster's clubs; `onChange` fires with the chosen club key. */
function clubPicker(clubs: Clubs, onChange: (key: string) => void, label = 'Club'): HTMLElement {
  const box = document.createElement('div');
  box.className = 'dlg-row';
  const byCountry = new Map<string, Map<string, string[]>>();
  for (const key of [...clubs.keys()].sort()) {
    const [country, league] = key.split(' / ');
    if (!byCountry.has(country)) byCountry.set(country, new Map());
    const leagues = byCountry.get(country)!;
    if (!leagues.has(league)) leagues.set(league, []);
    leagues.get(league)!.push(key);
  }
  const country = select([...byCountry.keys()]);
  let league = select([]);
  let club = select([]);
  const leagueField = labelled('League', league);
  const clubField = labelled(label, club);
  const fillLeagues = () => {
    const leagues = [...byCountry.get(country.value)!.keys()];
    const next = select(leagues);
    league.replaceWith(next);
    league = next;
    league.onchange = fillClubs;
    fillClubs();
  };
  const fillClubs = () => {
    const keys = byCountry.get(country.value)!.get(league.value)!;
    const next = select(keys.map((k) => k.split(' / ').slice(2).join(' / ')));
    next.querySelectorAll('option').forEach((o, i) => (o.value = keys[i]));
    club.replaceWith(next);
    club = next;
    club.onchange = () => onChange(club.value);
    onChange(club.value);
  };
  country.onchange = fillLeagues;
  box.append(labelled('Country', country), leagueField, clubField);
  // The fields were built with empty selects; swap in real ones now that handlers exist.
  league = leagueField.querySelector('select')!;
  club = clubField.querySelector('select')!;
  fillLeagues();
  return box;
}

/** Play → Squads: browse every club and its players, or start a friendly between two clubs. */
export function showSquads(format: MatchFormat, start: Launch): void {
  openDialog('Squads', 'Every club in the database, with each player\u2019s attributes. Pick two clubs for a friendly.', (roster, body, modal) => {
    const { players, attributes } = roster;
    const clubs = groupClubs(players);
    let home = '',
      away = '';
    const note = document.createElement('p');
    note.className = 'dlg-note';
    const play = document.createElement('button');
    play.className = 'btn primary';
    play.textContent = 'Play ' + format + ' friendly';
    const list = document.createElement('div');
    list.className = 'dlg-list';
    const update = () => {
      play.disabled = true;
      play.onclick = null;
      try {
        const pair = fixture(clubs.get(home) ?? [], clubs.get(away) ?? [], format);
        note.textContent = pair.map((s) => s.name + ' (' + s.starters.length + ')').join(' v ');
        play.disabled = false;
        play.onclick = () => {
          modal.close();
          start(pair);
        };
      } catch (error) {
        note.textContent = String(error instanceof Error ? error.message : error);
      }
    };
    const showPlayers = () => {
      list.replaceChildren();
      for (const p of clubs.get(home) ?? []) {
        const item = document.createElement('details');
        const name = document.createElement('summary');
        name.textContent = p[5] + '   ' + p[1];
        const fc = roster.fc?.[p[0]];
        if (fc) name.textContent += '  /  ' + fc[0] + ' OVR';
        const stats = document.createElement('div');
        stats.className = 'dlg-stats';
        if (fc) {
          const row = document.createElement('p');
          row.textContent = ['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY'].map((k, i) => k + ' ' + fc[i + 1]).join(' / ');
          stats.append(row);
        }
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
    const status = modal.querySelector('.dlg-status')!;
    status.textContent = players.length.toLocaleString() + ' players in ' + clubs.size + ' squads';
    body.append(
      Object.assign(document.createElement('h3'), { textContent: 'Your club' }),
      clubPicker(clubs, (k) => {
        home = k;
        showPlayers();
        update();
      }),
      Object.assign(document.createElement('h3'), { textContent: 'Opponent' }),
      clubPicker(
        clubs,
        (k) => {
          away = k;
          update();
        },
        'Opponent',
      ),
      play,
      note,
      list,
    );
  });
}

/** Career: continue the saved season, or choose a club and begin a new one. */
export function showCareer(format: MatchFormat, start: Launch, resume = false): void {
  void loadLogos();
  openDialog('Career', 'Run a club season by season: fixtures, transfers, staff, academy and contracts.', (roster, body, modal) => {
    const clubs = groupClubs(roster.players);
    let chosenFormat: MatchFormat = format;
    let source: 'real' | 'generated' | 'create' = 'real';
    let genSeed = Math.floor(Math.random() * 1e9);
    const countries = [...new Set([...clubs.keys()].map((k) => k.split(' / ')[0]))].sort();
    let country = countries[0] ?? 'Country';
    let tier: Tier = 4;
    let createName = '';
    let createShort = '';
    const enter = (season: Season) => {
      modal.close();
      openCareer(season, roster.players, start, hubView, () => {}, resume);
    };
    void saved().then((existing) => {
      if (existing && resume) return enter(existing);
      const host = document.createElement('div');
      const picker = document.createElement('div');
      body.append(host, picker);
      if (existing) {
        const card = document.createElement('div');
        card.className = 'continue-card';
        card.innerHTML = `${badge(existing.sides[0].name, 56)}<div><b>${esc(existing.sides[0].name)}</b><span>Season ${existing.year} · ${existing.log.length >= 12 ? 'complete' : 'fixture ' + (existing.log.length + 1) + ' of 12'}</span></div>`;
        const go = document.createElement('button');
        go.className = 'btn primary';
        go.textContent = 'Continue career';
        go.onclick = () => enter(existing);
        card.append(go);
        host.append(card);
      }
      const mount = () => {
        let key = '';
        const go = document.createElement('button');
        go.className = 'btn primary';
        go.textContent = 'Start a new career';
        go.onclick = async () => {
          if (!key && source !== 'create') return;
          try {
            let season: Season;
            if (source === 'real') season = startCareer(clubs.get(key)!, clubs, chosenFormat);
            else if (source === 'generated') {
              const league = generatedLeague(country, tier, genSeed, 6);
              season = startCareer(league.get(key)!, league, chosenFormat);
            } else {
              const made = createdLeague({ name: createName, short: createShort, country, tier }, genSeed);
              season = startCareer(made.clubs.get(made.key)!, made.clubs, chosenFormat);
              season.sides[0].short = cleanShort(createShort, createName);
            }
            if (existing && !confirm('Replace the saved career? Use Backup in the Manager screen first to keep it.')) return;
            await saved(() => season);
            enter(season);
          } catch (e) {
            alert(String(e instanceof Error ? e.message : e));
          }
        };
        const formats = document.createElement('div');
        formats.className = 'seg';
        for (const f of ['5v5', '11v11'] as MatchFormat[]) {
          const b = document.createElement('button');
          b.className = 'btn' + (f === chosenFormat ? ' on' : '');
          b.textContent = f;
          b.onclick = () => {
            chosenFormat = f;
            picker.replaceChildren();
            mount();
          };
          formats.append(b);
        }
        const sources = document.createElement('div');
        sources.className = 'seg';
        for (const [id, text] of [
          ['real', 'Real clubs'],
          ['generated', 'Generated clubs'],
          ['create', 'Create a club'],
        ] as const) {
          const b = document.createElement('button');
          b.className = 'btn' + (id === source ? ' on' : '');
          b.textContent = text;
          b.onclick = () => {
            source = id;
            picker.replaceChildren();
            mount();
          };
          sources.append(b);
        }
        const tierSelect = select(['3', '4', '5'], String(tier));
        tierSelect.onchange = () => {
          tier = Number(tierSelect.value) as Tier;
          picker.replaceChildren();
          mount();
        };
        const countrySelect = select(countries, country);
        countrySelect.onchange = () => {
          country = countrySelect.value;
          picker.replaceChildren();
          mount();
        };
        const tierField = labelled('Division level (3 is strongest, 5 is weakest)', tierSelect);
        const countryField = labelled('Country', countrySelect);
        let chooser: HTMLElement;
        if (source === 'real') {
          chooser = clubPicker(clubs, (k) => {
            key = k;
            go.textContent = 'Start a new career with ' + k.split(' / ').slice(2).join(' / ');
          });
        } else if (source === 'generated') {
          const league = generatedLeague(country, tier, genSeed, 6);
          const names = [...league.keys()];
          const clubSelect = select(names.map((k) => k.split(' / ')[2]));
          clubSelect.onchange = () => {
            key = names[clubSelect.selectedIndex];
            go.textContent = 'Start a new career with ' + clubSelect.value;
          };
          key = names[0];
          go.textContent = 'Start a new career with ' + clubSelect.value;
          const reroll = document.createElement('button');
          reroll.className = 'btn';
          reroll.textContent = 'New set of clubs';
          reroll.onclick = () => {
            genSeed = Math.floor(Math.random() * 1e9);
            picker.replaceChildren();
            mount();
          };
          chooser = Object.assign(document.createElement('div'), { className: 'dlg-row' });
          chooser.append(countryField, tierField, labelled('Club', clubSelect), reroll);
        } else {
          const nameInput = Object.assign(document.createElement('input'), {
            className: 'dlg-select',
            maxLength: 30,
            value: createName,
            placeholder: 'Club name',
          });
          const shortInput = Object.assign(document.createElement('input'), { className: 'dlg-select', maxLength: 3, value: createShort, placeholder: 'ABC' });
          nameInput.oninput = () => (createName = nameInput.value);
          shortInput.oninput = () => (createShort = shortInput.value);
          chooser = Object.assign(document.createElement('div'), { className: 'dlg-row' });
          chooser.append(labelled('Club name', nameInput), labelled('Short name (3 letters)', shortInput), countryField, tierField);
          go.textContent = 'Create the club and start';
        }
        picker.replaceChildren(Object.assign(document.createElement('h3'), { textContent: 'New career' }), formats, sources, chooser, go);
      };
      mount();
    });
  });
}
