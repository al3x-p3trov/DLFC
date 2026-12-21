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
 * Statistical match for clubs the manager is not playing. The goal model is shared with the
 * national pyramid, and the same condition reports as the live engine advance fitness, cards
 * and injuries. Only the user's match needs the full 120 Hz simulation.
 */

import { Rng } from '../core/rng';
import type { ClubSide, Starter } from '../sim/clubs';
import { FULL_MATCH_MINUTES, hash, reportsFor, type PlayerReport } from './condition';
import type { Result } from './league';
import { ovrOf } from './market';
import { simulateScore } from './pyramid';

/** Fast match data, with reports in home and away order for the caller's respective staff. */
export interface QuickMatch {
  score: Result['score'];
  goals: Result['goals'];
  reports: [PlayerReport[], PlayerReport[]];
}

const SCORING_WEIGHT: Record<Starter['role'], number> = { GK: 0.02, DEF: 0.2, MID: 0.65, FWD: 1.6 };

/** Repeatable score, goal scorers and cards for two prepared line-ups. */
export function quickResult(home: ClubSide, away: ClubSide, seed: number): QuickMatch {
  const strength = (side: ClubSide) => side.starters.reduce((sum, p) => sum + ovrOf(p), 0) / side.starters.length;
  const score = simulateScore(seed, strength(home), strength(away));
  const rng = new Rng(hash(seed, 'quick-match'));
  const goals: Result['goals'] = [];
  const play = (side: ClubSide, team: 0 | 1): PlayerReport[] => {
    const played = new Map<string, PlayerReport>();
    for (const p of side.starters) {
      let yellow = rng.chance(p.role === 'GK' ? 0.03 : 0.13) ? 1 : 0;
      const second = yellow > 0 && rng.chance(0.045);
      if (second) yellow = 2;
      const red = second || rng.chance(0.006);
      const minutes = red ? Math.floor(rng.range(25, FULL_MATCH_MINUTES)) : FULL_MATCH_MINUTES;
      played.set(p.uid, { uid: p.uid, minutes, yellow, red });
    }
    for (let g = 0; g < score[team]; g++) {
      const minute = 1 + Math.floor(rng.next() * FULL_MATCH_MINUTES);
      const eligible = side.starters.filter((p) => played.get(p.uid)!.minutes >= minute);
      // A forward has more scoring opportunities, but any player on the pitch can score.
      const candidates = eligible.length ? eligible : side.starters;
      const weight = candidates.map((p) => SCORING_WEIGHT[p.role] * ovrOf(p));
      let roll = rng.next() * weight.reduce((sum, w) => sum + w, 0);
      let scorer = candidates[candidates.length - 1];
      for (let i = 0; i < candidates.length; i++) {
        roll -= weight[i];
        if (roll >= 0) continue;
        scorer = candidates[i];
        break;
      }
      goals.push({ minute, team, name: scorer.name, ownGoal: false });
    }
    return reportsFor(side, played);
  };
  const reports: QuickMatch['reports'] = [play(home, 0), play(away, 1)];
  goals.sort((a, b) => a.minute - b.minute);
  return { score, goals, reports };
}
