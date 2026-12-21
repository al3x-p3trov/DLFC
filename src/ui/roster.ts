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

import { replaceSaved, saved } from '../game/leagueSave';
import type { Season } from '../game/league';
import { matchdayAt, scheduleOf } from '../game/fixtures';
import { SCOUT_MODE_LABELS, type ScoutMode } from '../game/scouting';
import { openCareer } from './career/shell';
import { hubView } from './career/hub';
import { mountCareerPreview } from './career/preview';
import { applyScenario, makeClassic, SCENARIOS, type ScenarioKey } from '../game/finance';
import { careerDivisions, careerLeague, GENERATED_TIERS, startCareer } from './career/start';
import { cleanShort, createdLeague, tierName, validClubName, type ClubSpec } from '../game/generate';
import { badge, esc, roleGroup } from './career/kit';
import { loadLogos } from './logos';
import type { MatchFormat } from '../sim/config';
import { fixture, type Fixture, type Member as Player, type Roster } from '../sim/clubs';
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

/** Starts a match from a screen; a season is passed for career fixtures. */
export type Launch = (teams: Fixture, season?: Season) => void;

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
        const positionLabel = document.createElement('span');
        positionLabel.className = 'role-label role-' + roleGroup(p[5]);
        positionLabel.textContent = p[5];
        name.append(positionLabel, '   ' + p[1]);
        const fc = roster.fc?.[p[0]];
        if (fc) name.append('  /  ' + fc[0] + ' OVR');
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
    let scouting: ScoutMode = 'normal';
    let genSeed = Math.floor(Math.random() * 1e9);
    const countries = [...new Set([...clubs.values()].map((p) => p[0][2]))].sort();
    const enter = (season: Season) => {
      modal.close();
      openCareer(season, roster.players, start, hubView, () => {}, resume);
    };
    let incompatible = '';
    void saved()
      .catch((error: unknown) => {
        incompatible = String(error instanceof Error ? error.message : error);
        const note = Object.assign(document.createElement('p'), { className: 'warn', textContent: incompatible });
        note.setAttribute('role', 'status');
        body.append(note);
        return undefined;
      })
      .then((existing) => {
        if (existing && resume) return enter(existing);
        const host = document.createElement('div');
        const picker = document.createElement('div');
        const preview = Object.assign(document.createElement('div'), { className: 'career-preview c-view' });
        preview.hidden = true;
        body.append(host, picker, preview);
        host.hidden = !existing;
        picker.hidden = !!existing;
        const back = Object.assign(document.createElement('button'), { className: 'btn small', textContent: 'Back to saved career' });
        back.hidden = !existing;
        back.onclick = () => {
          host.hidden = false;
          picker.hidden = true;
          host.querySelector('button')?.focus();
        };
        if (existing) {
          const card = document.createElement('div');
          card.className = 'continue-card';
          card.innerHTML = `${badge(existing.sides[0].name, 56)}<div><b>${esc(existing.sides[0].name)}</b><span>Season ${existing.year} · ${existing.log.length >= scheduleOf(existing).length ? 'complete' : 'Matchday ' + matchdayAt(existing.log.length, existing.sides.length)}</span></div>`;
          const go = document.createElement('button');
          go.className = 'btn primary';
          go.textContent = 'Continue career';
          go.onclick = () => enter(existing);
          const fresh = document.createElement('button');
          fresh.className = 'btn';
          fresh.textContent = 'New career';
          fresh.onclick = () => {
            host.hidden = true;
            picker.hidden = false;
            picker.querySelector('button')?.focus();
          };
          card.append(go);
          host.append(card, fresh);
        }
        const country = select(['None', ...countries]);
        const division = select(['None']);
        const club = select(['None']);
        for (const control of [country, division, club]) control.options[0].value = '';
        division.disabled = club.disabled = true;
        let league: Clubs = new Map();
        let custom: { spec: ClubSpec; key: string; clubs: Clubs } | undefined;

        const go = document.createElement('button');
        go.className = 'btn primary';
        go.textContent = 'Preview career';
        go.disabled = true;
        go.onclick = () => {
          if (!club.value) return;
          try {
            const started = startCareer(league.get(club.value)!, league, chosenFormat, undefined, scouting, clubs);
            const season = classic ? makeClassic(started) : applyScenario(started, scenario);
            if (custom?.key === club.value) season.sides[0].short = cleanShort(custom.spec.short, custom.spec.name);
            let saving = false;
            const returnToPicker = () => {
              if (saving) return;
              preview.hidden = true;
              picker.hidden = false;
              modal.classList.remove('career-preview-dialog');
              go.focus();
            };
            const begin = async () => {
              if (saving) return;
              if ((existing || incompatible) && !confirm('Replace the saved career? Use Backup in My profile first to keep it.')) return;
              saving = true;
              try {
                await replaceSaved(season);
                enter(season);
              } catch (e) {
                alert(String(e instanceof Error ? e.message : e));
              } finally {
                saving = false;
              }
            };
            picker.hidden = true;
            preview.hidden = false;
            modal.classList.add('career-preview-dialog');
            mountCareerPreview(preview, season, country.value, division.value, roster.players, returnToPicker, begin);
          } catch (e) {
            alert(String(e instanceof Error ? e.message : e));
          }
        };
        const formats = document.createElement('div');
        formats.className = 'seg';
        const formatButtons = new Map<MatchFormat, HTMLButtonElement>();
        for (const f of ['5v5', '11v11'] as MatchFormat[]) {
          const b = document.createElement('button');
          b.className = 'btn' + (f === chosenFormat ? ' on' : '');
          b.textContent = f;
          b.setAttribute('aria-pressed', String(f === chosenFormat));
          b.onclick = () => {
            chosenFormat = f;
            for (const [value, button] of formatButtons) {
              button.classList.toggle('on', value === f);
              button.setAttribute('aria-pressed', String(value === f));
            }
          };
          formatButtons.set(f, b);
          formats.append(b);
        }
        const speed = document.createElement('select');
        speed.className = 'dlg-select';
        for (const [mode, label] of Object.entries(SCOUT_MODE_LABELS)) speed.add(new Option(label, mode));
        speed.value = scouting;
        speed.onchange = () => (scouting = speed.value as ScoutMode);
        let classic = false;
        let scenario: ScenarioKey = 'normal';
        const scenarioBox = document.createElement('select');
        scenarioBox.className = 'dlg-select';
        for (const [k, v] of Object.entries(SCENARIOS)) scenarioBox.add(new Option(v.label, k));
        scenarioBox.onchange = () => (scenario = scenarioBox.value as ScenarioKey);
        const classicBox = document.createElement('select');
        classicBox.className = 'dlg-select';
        classicBox.add(new Option('Normal: manage the money', 'no'));
        classicBox.add(new Option('Classic: money is never short', 'yes'));
        classicBox.onchange = () => (classic = classicBox.value === 'yes');

        const create = document.createElement('button');
        create.className = 'btn';
        create.textContent = 'Create a club';
        create.setAttribute('aria-expanded', 'false');
        const reroll = document.createElement('button');
        reroll.className = 'btn';
        reroll.textContent = 'New set of clubs';
        reroll.hidden = true;

        const editor = document.createElement('div');
        editor.className = 'create-club';
        editor.hidden = true;
        const name = Object.assign(document.createElement('input'), { className: 'dlg-select', maxLength: 30, placeholder: 'Club name' });
        const short = Object.assign(document.createElement('input'), { className: 'dlg-select', maxLength: 3, placeholder: 'ABC' });
        const hint = Object.assign(document.createElement('p'), { className: 'dlg-note' });
        hint.setAttribute('role', 'status');
        const add = Object.assign(document.createElement('button'), { className: 'btn', textContent: 'Add club' });
        const cancel = Object.assign(document.createElement('button'), { className: 'btn', textContent: 'Cancel' });
        const fields = Object.assign(document.createElement('div'), { className: 'dlg-row' });
        fields.append(labelled('Club name', name), labelled('Short name (3 letters)', short));
        editor.append(hint, fields, add, cancel);

        const tier = () => GENERATED_TIERS.find((t) => tierName(t) === division.value);
        const syncEditor = () => {
          const eligible = !!country.value && tier() !== undefined;
          hint.textContent = eligible ? 'Choose the name and scoreboard code for your club.' : 'Choose a country and a generated division to create a club.';
          add.disabled = !eligible || !validClubName(name.value);
        };
        const closeEditor = () => {
          editor.hidden = true;
          create.setAttribute('aria-expanded', 'false');
        };
        const syncStart = () => {
          go.disabled = !club.value;
          go.textContent = club.value ? 'Preview ' + league.get(club.value)![0][4] : 'Preview career';
        };
        const fillClubs = (selected = '') => {
          league =
            custom && custom.spec.country === country.value && tierName(custom.spec.tier) === division.value
              ? custom.clubs
              : careerLeague(clubs, country.value, division.value, genSeed);
          club.replaceChildren(new Option('None', ''), ...[...league].map(([key, players]) => new Option(players[0][4], key)));
          club.disabled = !division.value;
          club.value = league.has(selected) ? selected : '';
          reroll.hidden = tier() === undefined;
          syncStart();
          syncEditor();
        };
        country.onchange = () => {
          division.replaceChildren(new Option('None', ''), ...careerDivisions(clubs, country.value).map((d) => new Option(d, d)));
          division.disabled = !country.value;
          fillClubs();
        };
        division.onchange = () => fillClubs();
        club.onchange = syncStart;
        name.oninput = syncEditor;
        create.onclick = () => {
          editor.hidden = !editor.hidden;
          create.setAttribute('aria-expanded', String(!editor.hidden));
          syncEditor();
          if (!editor.hidden) name.focus();
        };
        cancel.onclick = closeEditor;
        add.onclick = () => {
          const level = tier();
          if (!country.value || level === undefined || !validClubName(name.value)) return;
          const spec = { name: name.value, short: short.value, country: country.value, tier: level };
          custom = { spec, ...createdLeague(spec, genSeed) };
          fillClubs(custom.key);
          closeEditor();
          club.focus();
        };
        reroll.onclick = () => {
          genSeed = Math.floor(Math.random() * 1e9);
          if (custom && custom.spec.country === country.value && tierName(custom.spec.tier) === division.value) {
            custom = { spec: custom.spec, ...createdLeague(custom.spec, genSeed) };
            fillClubs(custom.key);
          } else {
            fillClubs();
          }
        };
        const chooser = Object.assign(document.createElement('div'), { className: 'dlg-row career-pickers' });
        const clubField = Object.assign(document.createElement('div'), { className: 'career-club-picker' });
        clubField.append(labelled('Club', club), create);
        chooser.append(labelled('Country', country), labelled('Division', division), clubField);
        picker.replaceChildren(
          back,
          Object.assign(document.createElement('h3'), { textContent: 'New career' }),
          formats,
          chooser,
          reroll,
          editor,
          labelled('Scouting speed', speed),
          labelled('Money', classicBox),
          labelled('Challenge', scenarioBox),
          go,
        );
      });
  });
}
