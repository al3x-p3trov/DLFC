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

import { ovrOf, squadOf } from '../../game/market';
import {
  MAX_RETRAIN,
  RETRAIN_SHARE,
  SESSIONS_PER_WEEK,
  TEAM_PLANS,
  cancelSession,
  giveSession,
  retrainTargets,
  sessionsGiven,
  sessionsLeft,
  setIntensity,
  setPlan,
  startRetrain,
  trainingOf,
  type Intensity,
  type TeamPlan,
} from '../../game/training';
import { abilityOf } from '../../game/playerAbility';
import { esc, Page, roleGroup } from './kit';
import { playerView } from './player';
import type { View } from './shell';

const TEXT: Record<Intensity, string> = {
  light: 'Players recover faster after matches and get hurt less. Weekly development is slower.',
  normal: 'The standard schedule.',
  intense: 'Weekly development is faster, but players recover more slowly and get hurt more often.',
};

const PLAN_TEXT: Record<TeamPlan, string> = {
  balanced: 'Everyone trains the same way.',
  attack: 'Forwards and midfielders develop faster; defenders and goalkeepers a little slower.',
  defence: 'Defenders and goalkeepers develop faster; forwards a little slower.',
  fitness: 'Older players decline more slowly; younger players develop slightly slower.',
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
    const name = (uid: string) => squad.find((q) => q.uid === uid)?.name ?? 'Player';
    const given = sessionsGiven(s);
    const left = sessionsLeft(s);
    const card = (q: (typeof squad)[number]) => {
      const booked = given.filter((u) => u === q.uid).length;
      const re = t.retrain[q.uid];
      const a = abilityOf(q);
      return `<div class="pcard ${roleGroup(q.role)}${booked ? ' picked' : ''}" ${p.open(() => c.open(playerView(q.uid)))}><span class="role">${esc(q.role)}${re ? ' · learning' : ''}</span><b>${esc(q.name)}</b><span class="ovr">${ovrOf(q)}</span><small>${booked ? booked + ' extra session' + (booked === 1 ? '' : 's') + ' this week' : a.current >= a.potential ? 'At potential' : 'Age ' + a.age}</small><div class="row">${p.btn('Extra session', () => void c.deal((old) => giveSession(old, q.uid)), 'primary', left <= 0)}${booked ? p.btn('Undo', () => void c.edit((old) => cancelSession(old, q.uid))) : ''}${p.btn(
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
      `<h3>Team plan</h3><div class="seg" role="group" aria-label="Team training plan">${TEAM_PLANS.map((plan) =>
        p.btn(plan[0].toUpperCase() + plan.slice(1), () => void c.edit((old) => setPlan(old, plan)), plan === t.plan ? 'primary' : ''),
      ).join('')}</div><p class="dim">${esc(PLAN_TEXT[t.plan])} It applies to the whole squad every week.</p>
      <h3>Schedule</h3><div class="seg" role="group" aria-label="Training schedule">${(['light', 'normal', 'intense'] as Intensity[])
        .map((i) => p.btn(i[0].toUpperCase() + i.slice(1), () => void c.edit((old) => setIntensity(old, i)), i === t.intensity ? 'primary' : ''))
        .join('')}</div><p class="dim">${esc(TEXT[t.intensity])}</p>
      <h3>Extra sessions: ${left} of ${SESSIONS_PER_WEEK} left this week</h3><p class="dim">An extra session speeds up one player's development this week, for players who get match minutes. You can give both to the same player. Better coaches and assistants also help.</p>
      ${retrainBox}
      ${learning ? `<h3>Retraining (${Object.keys(t.retrain).length} of ${MAX_RETRAIN})</h3><ul>${learning}</ul>` : ''}
      <h3>Squad</h3><div class="cards">${squad.map(card).join('')}</div>`,
    );
  },
};
