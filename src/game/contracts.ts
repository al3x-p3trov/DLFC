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

import type { ClubSide, Starter } from '../sim/clubs';
import type { Season } from './league';
import {
  bestXI,
  tidyTakers,
  marketOf,
  balance,
  MIN_SQUAD,
  MAX_SQUAD_SIZE,
  roleNeeds,
  squadOf,
  valueOf,
  yearsLeft,
  ovrOf,
  borrowedUids,
  limitSquad,
  withoutPlayer,
  freeAgentOf,
  type BidResult,
} from './market';

/** Longest contract a player can hold, in seasons. */
export const MAX_YEARS = 5;
/** Seasons added by a renewal. */
export const RENEWAL_YEARS = 2;

export { yearsLeft };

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
/**
 * Find current free agents by name and role, best overall first. This includes every released
 * player in the league pool, not just the managed club's former players.
 */
export function searchFreeAgents(s: Season, name: string, role = 'all'): Starter[] {
  const query = name.trim().toLocaleLowerCase();
  return freeAgents(s)
    .filter((p) => p.name.toLocaleLowerCase().includes(query) && (role === 'all' || p.role === role))
    .sort((a, b) => ovrOf(b) - ovrOf(a) || a.name.localeCompare(b.name) || a.uid.localeCompare(b.uid));
}

/** Cost in k of signing a free agent: a twentieth of his value. */
export const signingBonus = (p: Starter): number => Math.max(10, Math.round((valueOf(p) * 0.05) / 10) * 10);
export { MAX_SQUAD_SIZE };

/**
 * Release one of your own players: he leaves for nothing and joins the free agents. A borrowed player
 * cannot be released, and the squad must keep at least {@link MIN_SQUAD} players and enough of each role.
 */
export function releasePlayer(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const club = s.sides[0];
  const player = squadOf(club).find((p) => p.uid === uid);
  if (!player) return { ok: false, reason: 'He is not in your squad.' };
  if (borrowedUids(s, club.id).has(uid)) return { ok: false, reason: 'A borrowed player must return to his parent club.' };
  if (squadOf(club).length <= MIN_SQUAD) return { ok: false, reason: 'You need at least ' + MIN_SQUAD + ' players.' };
  const left = squadOf(club).filter((p) => p.uid !== uid);
  if (left.filter((p) => p.role === player.role).length < roleNeeds(club)[player.role]) return { ok: false, reason: 'You cannot spare a ' + player.role + '.' };
  const market = marketOf(s);
  const sides = s.sides.map((x, i) => (i === 0 ? withoutPlayer(x, uid) : x));
  return {
    ok: true,
    season: { ...s, sides, market: { ...market, pool: [...(market.pool ?? []), player] } },
    message: 'Released ' + player.name + '.',
  };
}

/** Sign a free agent for the managed club on a three-year deal, paying {@link signingBonus}. */
export function signFree(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const market = marketOf(s);
  const player = (market.pool ?? []).find((p) => p.uid === uid);
  if (!player) return { ok: false, reason: 'That player is no longer a free agent.' };
  const club = s.sides[0];
  const cost = signingBonus(player);
  if (balance(s, club.id) < cost) return { ok: false, reason: 'Not enough money. It costs ' + cost + 'k.' };
  if (squadOf(club).length >= MAX_SQUAD_SIZE) return { ok: false, reason: 'Your squad is full (' + MAX_SQUAD_SIZE + '). Release or sell a player first.' };
  const signed: Starter = { ...player, years: 3, leagueTier: club.leagueTier ?? 1 };
  const limited = limitSquad({ ...club, bench: [...club.bench, signed] }, borrowedUids(s, club.id));
  if (limited.released.some((p) => p.uid === uid)) return { ok: false, reason: 'Your squad is full and this player would be released.' };
  const sides = s.sides.map((x, i) => (i === 0 ? limited.side : x));
  const deal = { kind: 'free' as const, uid, from: club.id, to: club.id, fee: cost, round: s.log.length };
  const pool = [...(market.pool ?? []).filter((p) => p.uid !== uid), ...limited.released];
  return {
    ok: true,
    season: { ...s, sides, market: { ...market, pool, deals: [...market.deals, deal] } },
    message:
      'Signed ' + player.name + ' for ' + cost + 'k.' + (limited.released.length ? ' Released ' + limited.released.map((p) => p.name).join(', ') + '.' : ''),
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
      left.push(freeAgentOf(p));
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

/**
 * Computer clubs sign the free agents the managed club left unsigned. In club order, each club takes
 * at most one player: the best of those who beat its worst player in his role by 2 or more rating
 * points, if the club has room (below {@link MAX_SQUAD_SIZE}) and the signing bonus is at most 15% of
 * its budget. The bonus leaves the budget; the player joins the bench on a three-year deal.
 * Players nobody wants are simply released for good. Deterministic: no randomness.
 */
export function aiSignFree(
  sides: ClubSide[],
  pool: Starter[],
  budgets: Record<string, number>,
  managedIndex = 0,
): { sides: ClubSide[]; budgets: Record<string, number>; signed: { club: string; player: Starter }[] } {
  const left = [...pool].sort((a, b) => ovrOf(b) - ovrOf(a) || a.uid.localeCompare(b.uid));
  const out = [...sides];
  const money = { ...budgets };
  const signed: { club: string; player: Starter }[] = [];
  out.forEach((side, i) => {
    if (i === managedIndex) return;
    const squad = squadOf(side);
    if (squad.length >= MAX_SQUAD_SIZE) return;
    const pick = left.find((p) => {
      const mates = squad.filter((q) => q.role === p.role);
      const worst = mates.length ? Math.min(...mates.map(ovrOf)) : 0;
      return ovrOf(p) >= worst + 2 && signingBonus(p) <= (money[side.id] ?? 0) * 0.15;
    });
    if (!pick) return;
    left.splice(left.indexOf(pick), 1);
    money[side.id] = (money[side.id] ?? 0) - signingBonus(pick);
    out[i] = { ...side, bench: [...side.bench, { ...pick, years: 3, leagueTier: side.leagueTier ?? 1 }] };
    signed.push({ club: side.id, player: pick });
  });
  return { sides: out, budgets: money, signed };
}
