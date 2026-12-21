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
 * Player contracts: how many seasons a player has left, renewals and expiry.
 *
 * Idea: each player has `years` seasons left (a saved game from before contracts spreads them
 * from one to four years by a repeatable hash, so a whole squad never expires at once). Each
 * summer every contract loses a year. At zero a computer club quietly renews, but a player of
 * the managed club walks away unless the squad could not do without him, in which case he
 * stays on a one-year deal. Renewing early costs a tenth of the player's value.
 * Read next: {@link yearsLeft}, {@link renew}, {@link ageContracts}.
 */

import { hash } from './condition';
import type { ClubSide, Starter } from '../sim/clubs';
import type { Season } from './league';
import { bestXI, tidyTakers, marketOf, balance, MIN_SQUAD, roleNeeds, squadOf, valueOf, type BidResult } from './market';

/** Longest contract a player can hold, in seasons. */
export const MAX_YEARS = 5;
/** Seasons added by a renewal. */
export const RENEWAL_YEARS = 2;

/** Seasons left on a player's contract. Players without a stored value get a repeatable 1 to 4. */
export const yearsLeft = (p: Starter): number => p.years ?? 1 + (hash(0, p.uid, 'years') % 4);

/** Cost in k of renewing a player: a tenth of his value. */
export const renewalCost = (p: Starter): number => Math.max(10, Math.round((valueOf(p) * 0.1) / 10) * 10);

/** Extend a player of the managed club by {@link RENEWAL_YEARS}, paying {@link renewalCost}. */
export function renew(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const club = s.sides[0];
  const player = squadOf(club).find((p) => p.uid === uid);
  if (!player) return { ok: false, reason: 'Unknown player.' };
  if (yearsLeft(player) >= MAX_YEARS) return { ok: false, reason: player.name + ' is already on a long contract.' };
  const cost = renewalCost(player);
  if (balance(s, club.id) < cost) return { ok: false, reason: 'Not enough money. It costs ' + cost + 'k.' };
  const extend = (p: Starter): Starter => (p.uid === uid ? { ...p, years: Math.min(MAX_YEARS, yearsLeft(p) + RENEWAL_YEARS) } : p);
  const sides = s.sides.map((x, i) => (i === 0 ? { ...x, starters: x.starters.map(extend), bench: x.bench.map(extend) } : x));
  const market = marketOf(s);
  const deal = { kind: 'renewal' as const, uid, from: club.id, to: club.id, fee: cost, round: s.log.length };
  return {
    ok: true,
    season: { ...s, sides, market: { ...market, deals: [...market.deals, deal] } },
    message: 'Renewed ' + player.name + ' for ' + cost + 'k.',
  };
}

/** Players who can be re-signed as free agents. */
export const freeAgents = (s: Season): Starter[] => marketOf(s).pool ?? [];
/** Cost in k of signing a free agent: a twentieth of his value. */
export const signingBonus = (p: Starter): number => Math.max(10, Math.round((valueOf(p) * 0.05) / 10) * 10);
/** Largest squad the managed club may carry. */
export const MAX_SQUAD_SIZE = 24;

/** Sign a free agent for the managed club on a three-year deal, paying {@link signingBonus}. */
export function signFree(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const market = marketOf(s);
  const player = (market.pool ?? []).find((p) => p.uid === uid);
  if (!player) return { ok: false, reason: 'That player is no longer a free agent.' };
  const club = s.sides[0];
  if (squadOf(club).length >= MAX_SQUAD_SIZE) return { ok: false, reason: 'Your squad is full.' };
  const cost = signingBonus(player);
  if (balance(s, club.id) < cost) return { ok: false, reason: 'Not enough money. It costs ' + cost + 'k.' };
  const signed: Starter = { ...player, years: 3 };
  const sides = s.sides.map((x, i) => (i === 0 ? { ...x, bench: [...x.bench, signed] } : x));
  const deal = { kind: 'free' as const, uid, from: club.id, to: club.id, fee: cost, round: s.log.length };
  const pool = (market.pool ?? []).filter((p) => p.uid !== uid);
  return {
    ok: true,
    season: { ...s, sides, market: { ...market, pool, deals: [...market.deals, deal] } },
    message: 'Signed ' + player.name + ' for ' + cost + 'k.',
  };
}

/**
 * Take a year off every contract in the summer. `managed` says whether a human decides: if so,
 * expired players leave (never below {@link MIN_SQUAD} or the roles the eleven needs, and not a
 * starter's only cover). Otherwise expired contracts are renewed for three years.
 * Returns the new side and the names of players who left.
 */
export function ageContracts(side: ClubSide, managed: boolean): { side: ClubSide; left: Starter[] } {
  const aged = (p: Starter): Starter => ({ ...p, years: yearsLeft(p) - 1 });
  let starters = side.starters.map(aged),
    bench = side.bench.map(aged);
  const left: Starter[] = [];
  const keep = (p: Starter): Starter => ({ ...p, years: managed ? 1 : 3 });
  const needs = roleNeeds(side);
  for (const p of [...starters, ...bench]) {
    if ((p.years ?? 0) > 0) continue;
    const squad = [...starters, ...bench];
    const canLeave = managed && squad.length > MIN_SQUAD && squad.filter((q) => q.role === p.role).length > needs[p.role];
    if (canLeave) {
      starters = starters.filter((q) => q.uid !== p.uid);
      bench = bench.filter((q) => q.uid !== p.uid);
      left.push(p);
    } else {
      starters = starters.map((q) => (q.uid === p.uid ? keep(q) : q));
      bench = bench.map((q) => (q.uid === p.uid ? keep(q) : q));
    }
  }
  // A starter who left is replaced from the bench by the best player of his role.
  const roles = side.starters.map((p) => p.role);
  const next = starters.length === side.starters.length ? { ...side, starters, bench } : bestXI({ ...side, starters, bench }, [...starters, ...bench], roles);
  return { side: tidyTakers(next), left };
}
