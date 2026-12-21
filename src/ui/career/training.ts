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
 * The Training screen: team schedule, individual programmes and position retraining.
 */

import { ovrOf, squadOf, staffOf } from '../../game/market';
import {
  FOCUS_CEILING,
  MAX_FOCUS,
  MAX_RETRAIN,
  RETRAIN_SHARE,
  retrainTargets,
  setIntensity,
  startRetrain,
  toggleFocus,
  trainingOf,
  type Intensity,
} from '../../game/training';
import { esc, Page, roleGroup } from './kit';
import { playerView } from './player';
import type { View } from './shell';

const TEXT: Record<Intensity, string> = {
  light: 'Players recover faster after matches and get hurt less. Nobody gains extra.',
  normal: 'The standard schedule.',
  intense: 'Individual programmes gain one more point each summer, but players recover more slowly and get hurt more often.',
};

let picked = '';

/** Training: schedule, programmes and retraining. */
export const trainingView: View = {
  title: 'Training',
  render(box, c) {
    const p = new Page();
    const s = c.s;
    const t = trainingOf(s);
    const squad = squadOf(s.sides[0]).sort((a, b) => ovrOf(b) - ovrOf(a));
    const coach = staffOf(s, s.sides[0].id).coach;
    const gain = 1 + (coach >= 4 ? 1 : 0) + (t.intensity === 'intense' ? 1 : 0);
    const name = (uid: string) => squad.find((q) => q.uid === uid)?.name ?? 'Player';
    const card = (q: (typeof squad)[number]) => {
      const on = t.focus.includes(q.uid);
      const re = t.retrain[q.uid];
      return `<div class="pcard ${roleGroup(q.role)}${on ? ' picked' : ''}" ${p.open(() => c.open(playerView(q.uid)))}><span class="role">${esc(q.role)}${re ? ' · learning' : ''}</span><b>${esc(q.name)}</b><span class="ovr">${ovrOf(q)}</span><small>${on ? 'On a programme' : ovrOf(q) >= FOCUS_CEILING ? 'At his peak' : '+' + gain + ' a summer'}</small><div class="row">${p.btn(on ? 'End programme' : 'Programme', () => void c.deal((old) => toggleFocus(old, q.uid)), on ? '' : 'primary')}${p.btn(
        'Retrain',
        () => {
          picked = q.uid;
          c.refresh();
        },
        '',
        q.role === 'GK' || !!re,
      )}</div></div>`;
    };
    const target = squad.find((q) => q.uid === picked);
    const retrainBox = target
      ? `<div class="card"><h4>Retrain ${esc(target.name)} (${esc(target.role)})</h4><p class="dim">He takes the new position now at ${Math.round(RETRAIN_SHARE[0] * 100)}% of his rating, ${Math.round(RETRAIN_SHARE[1] * 100)}% after one summer and ${Math.round(RETRAIN_SHARE[2] * 100)}% after two. Only a reserve you can replace can be moved.</p><div class="row">${retrainTargets(
          target.role,
        )
          .map((to) =>
            p.btn(
              'To ' + to,
              () => {
                picked = '';
                void c.deal((old) => startRetrain(old, target.uid, to));
              },
              'primary',
            ),
          )
          .join('')}${p.btn('Cancel', () => {
          picked = '';
          c.refresh();
        })}</div></div>`
      : '';
    const learning = Object.entries(t.retrain)
      .map(
        ([uid, r]) =>
          `<li>${esc(name(uid))} is learning ${r.to}: ${Math.round(RETRAIN_SHARE[r.stage] * 100)}% now, ${Math.round(RETRAIN_SHARE[r.stage + 1] * 100)}% next summer.</li>`,
      )
      .join('');
    p.mount(
      box,
      `<h3>Schedule</h3><div class="seg" role="group" aria-label="Training schedule">${(['light', 'normal', 'intense'] as Intensity[])
        .map((i) => p.btn(i[0].toUpperCase() + i.slice(1), () => void c.edit((old) => setIntensity(old, i)), i === t.intensity ? 'primary' : ''))
        .join('')}</div><p class="dim">${esc(TEXT[t.intensity])}</p>
      <h3>Programmes (${t.focus.length} of ${MAX_FOCUS})</h3><p class="dim">Each summer a player on a programme gains ${gain} rating point${gain === 1 ? '' : 's'}${coach >= 4 ? ' (your coach adds one)' : ' (a coach of level 4 would add one)'}.</p>
      ${retrainBox}
      ${learning ? `<h3>Retraining (${Object.keys(t.retrain).length} of ${MAX_RETRAIN})</h3><ul>${learning}</ul>` : ''}
      <h3>Squad</h3><div class="cards">${squad.map(card).join('')}</div>`,
    );
  },
};
