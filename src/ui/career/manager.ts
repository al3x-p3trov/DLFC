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
 * Manager screens: the Manager menu, Jobs (resign and take an offer), and Backup and restore of
 * the season file.
 */

import { validateSave } from '../../game/leagueSave';
import { encodeSeason } from '../../game/leagueCodec';
import { canMove, changeClub, clubStrength, jobOffers, resign } from '../../game/jobs';
import { bar, esc, Page } from './kit';
import { boardOf } from '../../game/board';
import type { View } from './shell';

/** The Manager menu. */
export const managerView: View = {
  title: 'My profile',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `<div class="tiles three">
        ${p.tile('Manager jobs', c.s.unemployed ? 'You are unemployed: choose a club' : 'Resign or take an offer', () => c.open(jobsView))}
        ${p.tile('Backup and restore', 'Save the season to a file or load one', () => c.open(backupView))}
        ${p.tile('Reputation', 'Your standing and career status', () => c.open(reputationView))}
        ${p.tile('Leave the career', 'Back to the main menu (it stays saved)', () => c.leave())}
      </div>`,
    );
  },
};

/** Resign, and the clubs offering you a job between seasons. */
export const jobsView: View = {
  title: 'Manager jobs',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    if (!canMove(s)) {
      box.innerHTML = '<p class="dim">Job offers arrive between seasons, before the first fixture.</p>';
      return;
    }
    const offers = jobOffers(s);
    p.mount(
      box,
      `${
        s.unemployed
          ? ''
          : `<div class="card"><h4>Leave ${esc(s.sides[0].name)}</h4><p class="dim">You become unemployed and wait for offers.</p>${p.btn('Resign', () => {
              if (confirm('Resign as manager of ' + s.sides[0].name + '?')) void c.edit((old) => resign(old));
            })}</div>`
      }
      <h3>Offers</h3><div class="cards">${
        offers
          .map(
            (x) =>
              `<div class="card"><h4>${esc(x.name)}</h4><p class="dim">Squad rating ${Math.round(clubStrength(x))}</p>${p.btn('Take job', () => void c.edit((old) => changeClub(old, x.id)), 'primary')}</div>`,
          )
          .join('') || '<p class="dim">No club is offering you a job yet.</p>'
      }</div>`,
    );
  },
};

/** The manager's current reputation and employment status. */
export const reputationView: View = {
  title: 'Reputation',
  render(box, c) {
    const b = boardOf(c.s);
    box.innerHTML = `<div class="stats-row"><div class="stat"><span>Reputation</span><b>${b.reputation}%</b>${bar(b.reputation)}</div><div class="stat"><span>Season</span><b>${c.s.year}</b></div><div class="stat"><span>Current club</span><b>${c.s.unemployed ? 'Unemployed' : esc(c.s.sides[0].name)}</b></div></div>`;
  },
};

/** Save the season as a file, or load one back. */
export const backupView: View = {
  title: 'Backup and restore',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `<div class="card"><h4>Backup</h4><p class="dim">Download the current season as a file.</p>${p.btn('Download backup', () => {
        const link = document.createElement('a');
        link.download = 'dlfc-season-' + c.s.year + '.json';
        link.href = URL.createObjectURL(new Blob([JSON.stringify(encodeSeason(c.s))], { type: 'application/json' }));
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      })}</div>
      <div class="card"><h4>Restore</h4><p class="dim">Replace the saved season with a backup file.</p>${p.btn('Choose a backup file', () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = async () => {
          try {
            const file = input.files?.[0];
            if (!file) return;
            if (file.size > 5000000) throw Error('Backup too large');
            const restored = validateSave(JSON.parse(await file.text()));
            if (!confirm('Replace the saved season?')) return;
            await c.replace(restored);
            c.note('Season restored.');
          } catch (e) {
            c.note(String(e instanceof Error ? e.message : e));
          }
        };
        input.click();
      })}</div>`,
    );
  },
};
