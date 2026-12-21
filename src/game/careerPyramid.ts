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
 * The managed country's promotion ladder. The current division is stored in Season.sides;
 * every other division keeps its club squads here. At rollover the real results of the
 * managed league and seeded tables of the others go through the shared pyramid rules.
 */

import type { ClubSide, Starter } from '../sim/clubs';
import type { Season } from './league';
import { stadiumNameOf, ticketPriceOf } from './clubInfo';
import { createMarket, limitSquad, marketOf, ovrOf, squadOf } from './market';
import { divisionOf } from './regions';
import { playDivision, promoteAndRelegate, type Pyramid, type TableRow } from './pyramid';
import { hash } from './condition';
import { initializeAbility, withClubTier } from './playerAbility';

/** A division's identity and its clubs; the active division's list is kept in Season.sides. */
export interface CareerDivision {
  name: string;
  tier: number;
  clubs: ClubSide[];
}

/** All divisions in the manager's current country, including the active tier. */
export interface CareerPyramid {
  country: string;
  activeTier: number;
  divisions: CareerDivision[];
}

/** The active division's display name, independent of the club's original roster identity. */
export function careerDivision(s: Season): string {
  return s.pyramid?.divisions.find((d) => d.tier === s.pyramid?.activeTier)?.name ?? divisionOf(s.sides[0].id) ?? 'League';
}

/** All club identities in a save, including its inactive divisions. */
export function careerClubs(s: Season): ClubSide[] {
  return [...s.sides, ...(s.pyramid?.divisions.flatMap((d) => d.clubs) ?? [])];
}

/** Attach the country's remaining divisions, enforcing the registration limit for their clubs too. */
export function attachCareerPyramid(s: Season, country: string, activeTier: number, divisions: CareerDivision[]): Season {
  const released: Starter[] = [];
  const prepared = divisions.map((d) => ({
    ...d,
    clubs:
      d.tier === activeTier
        ? []
        : d.clubs.map((side) => {
            const limited = limitSquad(
              withClubTier(
                {
                  ...side,
                  starters: side.starters.map(initializeAbility),
                  bench: side.bench.map(initializeAbility),
                  stadiumName: stadiumNameOf(side),
                  ticketPrice: ticketPriceOf(side),
                },
                d.tier,
              ),
            );
            released.push(...limited.released);
            return limited.side;
          }),
  }));
  const inactive = prepared.flatMap((d) => d.clubs);
  const old = marketOf(s);
  const active = s.sides.map((side) => withClubTier(side, activeTier));
  const clubs = [...active, ...inactive];
  const market = createMarket(clubs);
  const pool = [...(old.pool ?? []).map((p) => ({ ...p, leagueTier: activeTier })), ...released];
  const players = [...clubs.flatMap(squadOf), ...pool];
  if (new Set(clubs.map((c) => c.id)).size !== clubs.length || new Set(players.map((p) => p.uid)).size !== players.length) {
    throw Error('A club or player belongs to more than one division.');
  }
  return {
    ...s,
    sides: active,
    pyramid: { country, activeTier, divisions: prepared },
    market: { ...old, budgets: market.budgets, staff: { ...market.staff, ...old.staff }, ...(pool.length ? { pool } : {}) },
  };
}

/** The next division membership after promotion and relegation, preserving the managed club at index zero. */
export function advanceCareerPyramid(
  s: Season,
  active: ClubSide[],
  inactive: CareerDivision[],
  standings: TableRow[],
): { sides: ClubSide[]; pyramid?: CareerPyramid } {
  if (!s.pyramid) return { sides: active };
  const strength = (side: ClubSide) => side.starters.reduce((sum, p) => sum + ovrOf(p), 0) / side.starters.length;
  const state = s.pyramid;
  const pyramid: Pyramid = {
    country: state.country === 'Türkiye' ? 'Turkey' : state.country,
    divisions: state.divisions.map((d) => ({
      name: d.name,
      tier: d.tier,
      clubs: (d.tier === state.activeTier ? s.sides : d.clubs).map((side) => ({
        id: side.id,
        name: side.name,
        strength: strength(side),
        reserve: side.reserve,
      })),
    })),
  };
  const tables: Record<string, TableRow[]> = {};
  for (const d of pyramid.divisions) {
    tables[d.name] = d.tier === state.activeTier ? standings : playDivision(d, hash(s.seed, s.year, d.name));
  }
  const moved = promoteAndRelegate(pyramid, tables, hash(s.seed, s.year, 'career-promotion')).pyramid;
  const byId = new Map([...active, ...inactive.flatMap((d) => d.clubs)].map((side) => [side.id, side]));
  const managed = active[0];
  const league = moved.divisions.find((d) => d.clubs.some((club) => club.id === managed.id));
  if (!league) throw Error('Managed club is missing from the next season.');
  const clubsFor = (clubs: readonly { id: string }[], tier: number) => clubs.map((club) => withClubTier(byId.get(club.id)!, tier));
  const next = clubsFor(league.clubs, league.tier);
  return {
    sides: [next.find((side) => side.id === managed.id)!, ...next.filter((side) => side.id !== managed.id)],
    pyramid: {
      country: state.country,
      activeTier: league.tier,
      divisions: moved.divisions.map((d) => ({ name: d.name, tier: d.tier, clubs: d.tier === league.tier ? [] : clubsFor(d.clubs, d.tier) })),
    },
  };
}
