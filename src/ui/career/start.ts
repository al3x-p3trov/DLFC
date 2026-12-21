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
 * Starting a career: build a four-club season around the chosen club and its nearest league rivals.
 */

import { createSeason, type Season } from '../../game/league';
import { selectSide, type Member } from '../../sim/clubs';
import type { MatchFormat } from '../../sim/config';

/** A new season for `home`, with three other clubs from its league, using `seed` for the fixtures. */
export function startCareer(home: Member[], clubs: Map<string, Member[]>, format: MatchFormat, seed = Math.floor(Math.random() * 1e9)): Season {
  const sides = [selectSide(home, format)];
  for (const pool of clubs.values()) {
    if (pool === home || pool[0][2] !== home[0][2] || pool[0][3] !== home[0][3]) continue;
    try {
      sides.push(selectSide(pool, format));
    } catch {
      continue;
    }
    if (sides.length === 4) break;
  }
  return createSeason(sides, format, seed);
}
