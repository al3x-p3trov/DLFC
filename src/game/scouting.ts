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
 * Scouting: how precisely a manager sees players at other clubs.
 *
 * Idea: your own players are known exactly, but a rival's rating is only an estimate. The
 * estimate is off by a repeatable amount that shrinks as the scouting network improves, from
 * six points at level 1 to exact at level 5. The error is fixed for a player and a season, so
 * reopening the screen never lets you "re-roll" for a luckier number. Read next:
 * {@link scoutedRating}.
 */

import { hash } from './condition';
import type { Season } from './league';
import { ovrOf, staffOf } from './market';
import type { Starter } from '../sim/clubs';

/** Largest possible error, in rating points, at each scouting level 0 to 5. */
export const SCOUT_ERROR = [8, 6, 4, 2, 1, 0] as const;

/** What the scouts report: a best guess and the range the true rating lies in. */
export interface ScoutReport {
  estimate: number;
  low: number;
  high: number;
  exact: boolean;
}

/**
 * The managed club's view of a player. Own players are exact. For others the estimate is the true
 * rating plus a repeatable error within the range for the club's scouting level.
 */
export function scoutedRating(s: Season, p: Starter): ScoutReport {
  const truth = ovrOf(p);
  const own = s.sides[0].starters.concat(s.sides[0].bench).some((q) => q.uid === p.uid);
  const range = own ? 0 : SCOUT_ERROR[Math.max(0, Math.min(5, staffOf(s, s.sides[0].id).scout))];
  const error = range === 0 ? 0 : (hash(s.seed, s.year, p.uid, 'scout') % (2 * range + 1)) - range;
  const estimate = Math.max(1, Math.min(99, truth + error));
  return { estimate, low: Math.max(1, estimate - range), high: Math.min(99, estimate + range), exact: range === 0 };
}
