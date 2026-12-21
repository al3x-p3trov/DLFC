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
 * Manager jobs: resigning, being unemployed and taking another club's offer.
 *
 * Idea: the managed club is always `sides[0]`, so changing club means moving the chosen club to
 * the front. That would scramble a season already under way (results refer to club positions),
 * so a move is only allowed before the first fixture. Offers depend on how well the last season
 * went: a champion may be offered clubs stronger than their own, a bottom-placed manager only
 * weaker ones. An unemployed manager can accept any club of similar standing and cannot
 * play, trade or choose tactics until they do. Read next: {@link jobOffers}, {@link changeClub}.
 */

import { freshBoard } from './board';
import type { ClubSide } from '../sim/clubs';
import { ovrOf } from './market';
import type { Season } from './league';

/** Rating points of extra pull a title gives: the champion gains this, last place none. */
export const TITLE_PULL = 6;

/** Average rating of a club's starting eleven. */
export function clubStrength(side: ClubSide): number {
  return side.starters.reduce((sum, p) => sum + ovrOf(p), 0) / side.starters.length;
}

/** Whether the manager may move now: only at the start of a season. */
export const canMove = (s: Season): boolean => s.log.length === 0;

/**
 * Clubs willing to hire the manager, best first. Empty when it is mid-season.
 * Rank 0 (champions) can reach clubs up to {@link TITLE_PULL} points stronger than their own;
 * after resigning, every club within that reach of the last club is available too.
 */
export function jobOffers(s: Season): ClubSide[] {
  if (!canMove(s)) return [];
  const last = (s.lastLeagueSize ?? s.sides.length) - 1;
  const rank = s.lastFinish ?? last;
  const reach = clubStrength(s.sides[0]) + TITLE_PULL * (1 - rank / last);
  return s.sides
    .slice(1)
    .filter((x) => clubStrength(x) <= reach)
    .sort((a, b) => clubStrength(b) - clubStrength(a));
}

/** Resign from the current club. Allowed only at the start of a season. */
export function resign(s: Season): Season {
  if (!canMove(s)) throw Error('You can only resign between seasons.');
  if (s.unemployed) throw Error('You are already unemployed.');
  return { ...s, unemployed: true, mentality: 'balanced' };
}

/** A market without the named heads and stands of the club that is being left. */
const withoutClubStaff = (m: NonNullable<Season['market']>): NonNullable<Season['market']> => {
  const { heads: _heads, stands: _stands, grounds: _grounds, debt: _debt, ...rest } = m;
  void _heads;
  void _stands;
  void _grounds;
  void _debt;
  return rest;
};

/** Take a job: the chosen club moves to the front and the manager is employed again. */
export function changeClub(s: Season, clubId: string): Season {
  if (!canMove(s)) throw Error('You can only change club between seasons.');
  if (!jobOffers(s).some((x) => x.id === clubId)) throw Error('That club is not offering you a job.');
  const chosen = s.sides.find((x) => x.id === clubId)!;
  // A new club has its own youth ladder, so the old one stays behind.
  return {
    ...s,
    sides: [chosen, ...s.sides.filter((x) => x.id !== clubId)],
    unemployed: false,
    mentality: 'balanced',
    lastFinish: s.sides.length - 1,
    lastLeagueSize: s.sides.length,
    lastTier: s.pyramid?.activeTier,
    youth: undefined,
    lineups: undefined,
    captain: undefined,
    ranks: undefined,
    instructions: undefined,
    talk: undefined,
    sellOns: undefined,
    board: freshBoard(s),
    // The old club's department heads and stands stay behind too.
    ...(s.market ? { market: withoutClubStaff(s.market) } : {}),
  };
}
