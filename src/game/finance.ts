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
 * Money in depth: a bank loan with yearly interest, a forecast of the budget at the end of the
 * season, and a fair-play check of the wage bill against the rest of the league. Borrowing and
 * repaying are deals, so the budget, the ledger and saves stay consistent.
 */

import { scheduleOf } from './fixtures';
import type { Season } from './league';
import { ADDON_SHARE, balance, debtOf, fixtureNet, INSTALMENT_GAP, MAX_INSTALMENTS, marketOf, staffOf, wageBill, type BidResult, type Deal } from './market';

/** The most the bank lends in total, in k. */
export const BANK_LIMIT = 50000;
/** Smallest borrowing or repayment step, in k. */
export const BANK_STEP = 1000;

const me = (s: Season): string => s.sides[0].id;

/**
 * Turn the most recent transfer the managed club bought into an instalment plan: one part now and the
 * rest every {@link INSTALMENT_GAP} fixtures. Unpaid parts are settled in the summer.
 */
export function spreadPayment(s: Season, plan: number): Season {
  if (!Number.isInteger(plan) || plan < 2 || plan > MAX_INSTALMENTS) return s;
  const m = marketOf(s);
  const at = m.deals.map((d) => d.kind === 'transfer' && d.to === me(s) && !d.plan).lastIndexOf(true);
  if (at < 0) return s;
  return { ...s, market: { ...m, deals: m.deals.map((d, i) => (i === at ? { ...d, plan } : d)) } };
}

/** Make the most recent transfer the managed club bought partly an add-on: 20% of the fee is paid only after ten appearances. */
export function addOnPayment(s: Season): Season {
  const m = marketOf(s);
  const at = m.deals.map((d) => d.kind === 'transfer' && d.to === me(s) && !d.plan && !d.addon).lastIndexOf(true);
  if (at < 0) return s;
  const addon = Math.round(m.deals[at].fee * ADDON_SHARE);
  if (addon < 1 || addon >= m.deals[at].fee) return s;
  return { ...s, market: { ...m, deals: m.deals.map((d, i) => (i === at ? { ...d, addon } : d)) } };
}

/** How much more the bank would lend. */
export const creditLeft = (s: Season): number => Math.max(0, BANK_LIMIT - debtOf(s));

const bankDeal = (s: Season, kind: 'borrow' | 'repay', fee: number): Deal => ({ kind, uid: 'bank', from: me(s), to: me(s), fee, round: s.log.length });

/** Borrow `amount` k from the bank, up to the limit. */
export function borrow(s: Season, amount: number): BidResult {
  const a = Math.round(amount);
  if (!Number.isFinite(a) || a < BANK_STEP) return { ok: false, reason: 'The smallest loan is ' + BANK_STEP + 'k.' };
  if (a > creditLeft(s)) return { ok: false, reason: 'The bank will only lend ' + creditLeft(s) + 'k more.' };
  const m = marketOf(s);
  return { ok: true, season: { ...s, market: { ...m, deals: [...m.deals, bankDeal(s, 'borrow', a)] } }, message: 'Borrowed ' + a + 'k.' };
}

/** Repay `amount` k of the debt from the budget. */
export function repay(s: Season, amount: number): BidResult {
  const a = Math.min(Math.round(amount), debtOf(s));
  if (!Number.isFinite(a) || a < 1) return { ok: false, reason: 'You owe the bank nothing.' };
  if (a > balance(s, me(s))) return { ok: false, reason: 'You cannot afford that.' };
  const m = marketOf(s);
  return { ok: true, season: { ...s, market: { ...m, deals: [...m.deals, bankDeal(s, 'repay', a)] } }, message: 'Repaid ' + a + 'k.' };
}

/** The budget at the end of the season if every remaining fixture earns what a draw does today. */
export function forecast(s: Season): { now: number; end: number; left: number } {
  const side = s.sides[0];
  const left = scheduleOf(s).filter((pair, i) => pair.includes(0) && i >= s.log.length).length;
  const perFixture = fixtureNet(side, staffOf(s, side.id), 0, 0) + 60;
  const now = balance(s, side.id);
  return { now, end: now + perFixture * left, left };
}

/** Fair play: the wage bill against the league's average, as a verdict for the finances screen. */
export function fairPlay(s: Season): { ratio: number; verdict: 'fine' | 'high' | 'excessive' } {
  const bills = s.sides.map((x) => wageBill(x, staffOf(s, x.id)));
  const avg = bills.reduce((a, b) => a + b, 0) / bills.length;
  const ratio = avg > 0 ? bills[0] / avg : 1;
  return { ratio, verdict: ratio > 2 ? 'excessive' : ratio > 1.5 ? 'high' : 'fine' };
}
