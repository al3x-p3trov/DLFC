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
 * The manager's academy decisions: promote a player to the next age-group team, or into the first
 * team. The rules (a minimum age of 14 for the U19s, the U21s and the first team) live in `youth.ts`;
 * this file applies them to a season.
 */

import type { Season } from './league';
import { youthOf } from './league';
import { MAX_SQUAD_SIZE, staffOf, squadOf, type BidResult } from './market';
import { academyTeams, promoteFirstTeam, promoteYouth } from './youth';
import { limitSquad, bestXI } from './market';

/** How many age-group teams the managed club runs right now. */
export function teamsOf(s: Season): number {
  return academyTeams(s.sides[0], s.sides, staffOf(s, s.sides[0].id).academy);
}

/** Move a player to the next team up, if his age allows it. */
export function promoteTeam(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const r = promoteYouth(youthOf(s), uid);
  return r.ok ? { ok: true, season: { ...s, youth: r.youth }, message: r.message } : r;
}

/** Take a player into the first team. He needs to be 14 or older and the squad needs a free place. */
export function promoteFirst(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const side = s.sides[0];
  if (squadOf(side).length >= MAX_SQUAD_SIZE) return { ok: false, reason: 'Your squad is full (' + MAX_SQUAD_SIZE + '). Release or sell a player first.' };
  const r = promoteFirstTeam(youthOf(s), uid, staffOf(s, side.id).training);
  if (!r.ok) return r;
  const player = { ...r.player, leagueTier: side.leagueTier ?? 1 };
  const limited = limitSquad(bestXI(side, [...squadOf(side), player]));
  if (limited.released.some((p) => p.uid === uid)) return { ok: false, reason: 'The squad has no room for him.' };
  return { ok: true, season: { ...s, youth: r.youth, sides: s.sides.map((x, i) => (i === 0 ? limited.side : x)) }, message: r.message };
}
