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
 * Worldwide recruitment. {@link negotiate} is the one door for the manager's buys and loans: it
 * enforces the registration windows, lets rival clubs bid, and then completes the deal with a club in
 * your league (`bid`), in another division of your country, or anywhere in the roster.
 *
 * Everything is derived from the season seed and the number of fixtures played, never from a random
 * call: asking again in the same week gives the same answer, and a rival's interest changes weekly.
 */

import type { Member, Starter } from '../sim/clubs';
import { currentWeek, transferWindow, calendarOf } from './calendar';
import { careerClubs } from './careerPyramid';
import { hash } from './condition';
import type { Season } from './league';
import {
  answerOffer,
  askingPrice,
  balance,
  bestXI,
  bid,
  borrowedUids,
  dealsDone,
  limitSquad,
  loanBlock,
  loanFee,
  marketOf,
  MAX_DEALS,
  MAX_SQUAD_SIZE,
  MIN_SQUAD,
  roleNeeds,
  squadOf,
  withoutPlayer,
  type BidResult,
  type Deal,
} from './market';
import { transferPool, type TransferCandidate } from './transferSearch';

/** Whether the current week is the last one of an open registration window. */
export function deadlineDay(s: Season): boolean {
  const open = transferWindow(s);
  if (!open) return false;
  const weeks = calendarOf(s);
  const here = currentWeek(s).number;
  return weeks[here]?.window !== open;
}

/** The manager's window message: what is open, whether it is the final week, or when it next opens. */
export function windowStatus(s: Season): { open: boolean; label: string } {
  const open = transferWindow(s);
  if (open)
    return { open: true, label: deadlineDay(s) ? 'Deadline day: the ' + open + ' window closes this week' : 'The ' + open + ' transfer window is open' };
  const weeks = calendarOf(s);
  const next = weeks.slice(currentWeek(s).number).find((w) => w.window);
  return { open: false, label: next ? 'The transfer window is closed until matchday ' + next.matchday : 'The transfer window is closed until next summer' };
}

/** Rival clubs bid on a target in a given week, more often on deadline day. */
const RIVAL_CHANCE = 18;
const RIVAL_CHANCE_DEADLINE = 45;

/** A rival club's offer for a player this week in k, if one has come in. */
export function rivalOffer(s: Season, p: Starter): number | undefined {
  const chance = deadlineDay(s) ? RIVAL_CHANCE_DEADLINE : RIVAL_CHANCE;
  if (hash(s.seed, s.year, p.uid, 'rival', s.log.length) % 100 >= chance) return undefined;
  const premium = 1.12 + (0.2 * (hash(s.seed, s.year, p.uid, 'rival fee', s.log.length) % 100)) / 100;
  return Math.round((askingPrice(s, p) * premium) / 10) * 10;
}

/** The registration window for one deal; free agents can be signed at any time. */
export function windowGate(s: Season): string | undefined {
  const status = windowStatus(s);
  return status.open ? undefined : status.label + '.';
}

function acceptWorld(s: Season, candidate: TransferCandidate, fee: number, kind: 'transfer' | 'loan'): BidResult {
  const player = candidate.player;
  const buyerSide = s.sides[0];
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const price = kind === 'loan' ? loanFee(player) : Math.round(fee);
  if (!Number.isFinite(price) || price < 0) return { ok: false, reason: 'Enter a valid fee.' };
  if (kind === 'loan') {
    const blocked = loanBlock(buyerSide, player, candidate.rank ?? 99);
    if (blocked) return { ok: false, reason: blocked };
  }
  if (squadOf(buyerSide).length >= MAX_SQUAD_SIZE) return { ok: false, reason: 'Your squad is full (' + MAX_SQUAD_SIZE + '). Release or sell a player first.' };
  if (dealsDone(s, buyerSide.id) >= MAX_DEALS) return { ok: false, reason: 'You have reached ' + MAX_DEALS + ' deals this season.' };
  if (balance(s, buyerSide.id) < price) return { ok: false, reason: 'Not enough money. You have ' + balance(s, buyerSide.id) + 'k.' };
  if (kind === 'transfer') {
    const reply = answerOffer(s, player, price);
    if (reply.answer === 'reject') return { ok: false, reason: 'Offer rejected. That is far too low.' };
    if (reply.answer === 'counter') return { ok: false, reason: 'They want ' + reply.price + 'k.', counter: reply.price };
  }
  const protectedUids = borrowedUids(s, buyerSide.id);
  if (kind === 'loan') protectedUids.add(player.uid);
  const signed: Starter = { ...player, leagueTier: buyerSide.leagueTier ?? 1, years: player.years ?? 3 };
  const limited = limitSquad(bestXI(buyerSide, [...squadOf(buyerSide), signed]), protectedUids);
  if (limited.released.some((p) => p.uid === player.uid)) return { ok: false, reason: 'The squad is full and this player would be released.' };
  const market = marketOf(s);
  const pool = limited.released.length ? [...(market.pool ?? []), ...limited.released] : market.pool;
  let sides = s.sides.map((x, i) => (i === 0 ? limited.side : x));
  let pyramid = s.pyramid;
  if (candidate.where === 'pyramid' && kind === 'transfer' && pyramid) {
    // The player leaves the club in your country's other division; a loan keeps his place there.
    const from = careerClubs(s).find((x) => x.id === candidate.clubId);
    if (!from || squadOf(from).length <= MIN_SQUAD) return { ok: false, reason: candidate.club + ' cannot sell: their squad is too small.' };
    if (squadOf(from).filter((p) => p.role === player.role).length <= roleNeeds(from)[player.role])
      return { ok: false, reason: candidate.club + ' cannot spare a ' + player.role + '.' };
    pyramid = {
      ...pyramid,
      divisions: pyramid.divisions.map((d) => ({ ...d, clubs: d.clubs.map((x) => (x.id === candidate.clubId ? withoutPlayer(x, player.uid) : x)) })),
    };
  }
  const deal: Deal = { kind, uid: player.uid, from: candidate.clubId ?? 'world', to: buyerSide.id, fee: price, round: s.log.length };
  return {
    ok: true,
    season: { ...s, sides, ...(pyramid ? { pyramid } : {}), market: { ...market, ...(pool ? { pool } : {}), deals: [...market.deals, deal] } },
    message:
      (kind === 'loan' ? 'Loaned ' : 'Signed ') +
      player.name +
      ' from ' +
      candidate.club +
      ' for ' +
      price +
      'k.' +
      (limited.released.length ? ' Released ' + limited.released.map((p) => p.name).join(', ') + '.' : ''),
  };
}

/**
 * Buy or borrow a player for the managed club, wherever he plays.
 *
 * The registration window must be open, and a rival may have offered more this week: match its offer to
 * win him. A player at a rival in your league goes through `bid`; players elsewhere in your country or
 * abroad go through their own club's answer, which follows the same 90% rule on the asking price.
 */
export function negotiate(s: Season, roster: readonly Member[], uid: string, fee: number, kind: 'transfer' | 'loan' = 'transfer'): BidResult {
  const closed = windowGate(s);
  if (closed) return { ok: false, reason: closed };
  const candidate = transferPool(s, roster).find((c) => c.player.uid === uid);
  if (!candidate || candidate.free) return { ok: false, reason: 'That player is not available.' };
  if (kind === 'transfer') {
    const rival = rivalOffer(s, candidate.player);
    if (rival !== undefined && Math.round(fee) < rival)
      return {
        ok: false,
        reason: 'Another club has offered ' + rival + 'k' + (deadlineDay(s) ? ' on deadline day' : '') + '. Match it to sign him.',
        counter: rival,
      };
  }
  if (candidate.where === 'league') return bid(s, s.sides[0].id, uid, fee, kind);
  return acceptWorld(s, candidate, fee, kind);
}
