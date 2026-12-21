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
 * Club identity and information for the career ticker. The asset value and fan approval are
 * recomputed from the career's actual state, so transfers, upgrades and results update them.
 */

import type { ClubSide } from '../sim/clubs';
import { confidenceNow } from './board';
import { scheduleOf } from './fixtures';
import type { Season } from './league';
import { squadOf, staffOf, valueOf } from './market';

/** Standard ticket price, in game currency units. */
export const DEFAULT_TICKET_PRICE = 25;

/** A saved stadium name, or the generated default for a club without one. */
export const stadiumNameOf = (side: ClubSide): string => side.stadiumName ?? side.name.slice(0, 170) + ' Stadium';

/** The standard ticket price saved with the club. */
export const ticketPriceOf = (side: ClubSide): number => side.ticketPrice ?? DEFAULT_TICKET_PRICE;

/** Estimated assets in k: the squad, ground, academy and training facilities. */
export function clubValue(s: Season, side = s.sides[0]): number {
  const staff = staffOf(s, side.id);
  const players = squadOf(side).reduce((sum, p) => sum + valueOf(p), 0);
  return players + 2500 * staff.stadium ** 2 + 1000 * (staff.academy ** 2 + staff.training ** 2);
}

/** Supporter approval, 0 to 100, responds to recent form, board confidence and ticket affordability. */
export function fanApproval(s: Season): number {
  const form: number[] = [];
  const schedule = scheduleOf(s);
  for (const result of s.log) {
    const pair = schedule[result.index] as readonly number[];
    const side = pair.indexOf(0);
    if (side < 0) continue;
    const goalDifference = result.score[side] - result.score[1 - side];
    form.push(goalDifference > 0 ? 6 : goalDifference < 0 ? -6 : 1);
  }
  const recent = form.slice(-5).reduce((sum, points) => sum + points, 0);
  const confidence = (confidenceNow(s) - 60) * 0.4;
  const price = (DEFAULT_TICKET_PRICE - ticketPriceOf(s.sides[0])) * 0.5;
  return Math.max(0, Math.min(100, Math.round(50 + recent + confidence + price)));
}
