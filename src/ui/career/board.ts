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
 * The board screen (goals, confidence, reputation, warnings) and the press conference card.
 */

import { answerPress, boardOf, confidenceNow, goalStatus, pressQuestion, verdictOf, SACK_BELOW } from '../../game/board';
import { matchesPerClub } from '../../game/fixtures';
import { ordinal } from '../../game/league';
import { bar, esc, Page } from './kit';
import type { Ctx, View } from './shell';

/** The press question before the next match as a card with three answer buttons, or '' when there is none. */
export function pressCard(c: Ctx, page: Page): string {
  const q = pressQuestion(c.s);
  if (!q) return '';
  const tone = ['Careful', 'Measured', 'Bold'];
  return `<div class="card press"><p class="eyebrow">Press conference</p><p><b>${esc(q.text)}</b></p><div class="row">${q.answers
    .map((a, i) => page.btn(tone[i] + ': ' + a, () => void c.edit((old) => answerPress(old, i))))
    .join('')}</div><p class="dim">Bold answers win the board over after a victory and cost you after a defeat.</p></div>`;
}

/** Goals, confidence, reputation and the last verdict. */
export const boardView: View = {
  title: 'Board',
  render(box, c) {
    const s = c.s;
    const p = new Page();
    if (s.unemployed) {
      box.textContent = 'You have no club, so there is no board. Take a job from My profile.';
      return;
    }
    const b = boardOf(s);
    const st = goalStatus(s);
    const total = matchesPerClub(s.sides.length);
    const now = confidenceNow(s);
    const v = verdictOf(s);
    const mark = (ok: boolean, possible: boolean) =>
      ok ? '<b class="ok">On track</b>' : possible ? '<b class="warn">Not yet</b>' : '<b class="bad">Missed</b>';
    p.mount(
      box,
      `<div class="stats-row"><div class="stat"><span>Board confidence</span><b>${now}%</b>${bar(now)}</div><div class="stat"><span>Reputation</span><b>${b.reputation}</b>${bar(b.reputation)}</div><div class="stat"><span>Warnings</span><b>${b.warnings}</b></div></div>
      <h3>This season's goals</h3>
      <ul class="rows"><li><span>Finish ${ordinal(st.goals.place)} or higher <span class="dim">(now ${ordinal(st.place)})</span></span>${st.played >= total ? mark(st.placeMet, false) : mark(st.placeMet, true)}</li><li><span>Win ${st.goals.wins} of ${total} matches <span class="dim">(won ${st.wins})</span></span>${mark(st.winsMet, st.winsPossible)}</li></ul>
      ${v ? `<div class="card"><h4>Verdict: ${esc(v.verdict)}</h4><p class="dim">Final confidence ${v.confidence}%.${v.verdict === 'sacked' ? ' You will lose the job when the next season starts.' : ''}</p></div>` : ''}
      ${pressCard(c, p)}
      <p class="dim">Wins add confidence, defeats take it away, and meeting the goals matters at the end of the season. Below ${SACK_BELOW}% after a warning, the board sacks you. A good reputation gives you more patience at the start of each season.</p>`,
    );
  },
};
