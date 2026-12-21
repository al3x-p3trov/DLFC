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
 * Player swaps: offer one of your players to a league club in part exchange for one of theirs. The
 * other club values your player at his asking price and pays that into your budget, you pay the
 * price of theirs, so the cash you add is the difference. Both moves are ordinary deals, so the
 * budget, the ledger and the saves stay consistent.
 */

import type { Season } from './league';
import { windowGate } from './world';
import { askingPrice, balance, bid, borrowedUids, ovrOf, squadOf, type BidResult } from './market';

/** The most a swap partner's rating may exceed the player offered. */
export const SWAP_GAP = 8;

/** What the swap would cost you in cash, in k (negative when you would receive money). */
export function swapCost(s: Season, targetUid: string, giveUid: string): number | undefined {
  const target = s.sides
    .slice(1)
    .flatMap(squadOf)
    .find((p) => p.uid === targetUid);
  const give = squadOf(s.sides[0]).find((p) => p.uid === giveUid);
  return target && give ? askingPrice(s, target) - askingPrice(s, give) : undefined;
}

/** Swap `giveUid` for `targetUid`, a player at a league club. */
export function swapPlayers(s: Season, targetUid: string, giveUid: string): BidResult {
  const closed = windowGate(s);
  if (closed) return { ok: false, reason: closed };
  const me = s.sides[0];
  const clubIndex = s.sides.findIndex((x, i) => i > 0 && squadOf(x).some((p) => p.uid === targetUid));
  if (clubIndex < 0) return { ok: false, reason: 'Swaps only work with clubs in your league.' };
  const club = s.sides[clubIndex];
  const target = squadOf(club).find((p) => p.uid === targetUid)!;
  const give = squadOf(me).find((p) => p.uid === giveUid);
  if (!give) return { ok: false, reason: 'He is not in your squad.' };
  if (borrowedUids(s, me.id).has(giveUid)) return { ok: false, reason: give.name + ' is on loan and cannot be offered.' };
  if (ovrOf(give) + SWAP_GAP < ovrOf(target)) return { ok: false, reason: club.name + ' want a better player than ' + give.name + ' for ' + target.name + '.' };
  const cost = askingPrice(s, target) - askingPrice(s, give);
  if (cost > 0 && balance(s, me.id) < cost) return { ok: false, reason: 'You cannot afford the ' + cost + 'k difference.' };
  const sold = bid(s, club.id, giveUid, askingPrice(s, give));
  if (!sold.ok) return { ok: false, reason: club.name + ' cannot take ' + give.name + ': ' + sold.reason };
  const bought = bid(sold.season, me.id, targetUid, askingPrice(sold.season, target));
  if (!bought.ok) return { ok: false, reason: bought.reason };
  return { ok: true, season: bought.season, message: 'Swapped ' + give.name + ' for ' + target.name + (cost > 0 ? ', adding ' + cost + 'k.' : '.') };
}
