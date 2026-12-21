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
 * Group draws shared by the international tournament and the continental cup.
 * Kept apart so neither of those modules has to import the other.
 */

import type { PyramidClub } from './pyramid';

/** Teams in each group; the last group takes the remainder. */
export const GROUP_SIZE = 4;

/**
 * Deal teams into groups by snake order of strength (1 to n, then n back to 1), so groups are of
 * similar total strength. Needs the teams sorted strongest first.
 */
export function drawGroups(teams: PyramidClub[]): PyramidClub[][] {
  const count = Math.ceil(teams.length / GROUP_SIZE);
  const groups: PyramidClub[][] = Array.from({ length: count }, () => []);
  teams.forEach((team, i) => {
    const lap = Math.floor(i / count),
      at = i % count;
    groups[lap % 2 === 0 ? at : count - 1 - at].push(team);
  });
  return groups;
}
