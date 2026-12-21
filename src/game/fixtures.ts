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
 * The fixed calendar of the four-club season: six rounds, home and away, two matches a round.
 * Entries are indices into the season's club list; club 0 is the managed club. Kept separate
 * from `league.ts` so money and squad modules can read it without importing the whole season.
 */
export const schedule = [
  [0, 1],
  [2, 3],
  [2, 0],
  [3, 1],
  [0, 3],
  [1, 2],
  [1, 0],
  [3, 2],
  [0, 2],
  [1, 3],
  [3, 0],
  [2, 1],
] as const;
