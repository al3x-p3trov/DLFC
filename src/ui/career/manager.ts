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

import { saved, validateSave } from '../../game/leagueSave';
import { canMove, changeClub, clubStrength, jobOffers, resign } from '../../game/jobs';
import { esc, Page } from './kit';
import type { View } from './shell';

/** The Manager menu. */
export const managerView: View = {
  title: 'Manager',
  render(box, c) {
    const p = new Page();
    p.mount(
      box,
      `<div class="tiles three">
        ${p.tile('Jobs', c.s.unemployed ? 'You are unemployed: choose a club' : 'Resign or take an offer', () => c.open(jobsView))}
        ${p.tile('Backup and restore', 'Save the season to a file or load one', () => c.open(backupView))}
        ${p.tile('Leave career', 'Back to the main menu (it stays saved)', () => c.leave())}
      </div>`,
    );
  },
};

/** Resign, and the clubs offering you a job between seasons. */
export const jobsView: View = {
  title: 'Jobs',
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
        link.href = URL.createObjectURL(new Blob([JSON.stringify(c.s)], { type: 'application/json' }));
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
            await saved(() => restored);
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
