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
import { hash } from './condition';
import { windowGate } from './world';
import type { Starter } from '../sim/clubs';
import type { Season } from './league';
import {
  ADDON_SHARE,
  askingPrice,
  balance,
  bid,
  squadOf,
  debtOf,
  fixtureNet,
  INSTALMENT_GAP,
  MAX_INSTALMENTS,
  marketOf,
  staffOf,
  wageBill,
  type BidResult,
  type Deal,
} from './market';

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

/** Share of the fee given up for a sell-on clause, and the share of a later sale owed. */
export const SELL_ON_DISCOUNT = 0.08;
export const SELL_ON_PCT = 10;

/** Make the latest transfer the managed club bought carry a 10% sell-on clause in return for 8% off the fee. */
export function sellOnClause(s: Season): Season {
  const m = marketOf(s);
  const at = m.deals.map((d) => d.kind === 'transfer' && d.to === me(s) && !d.plan && !d.addon).lastIndexOf(true);
  if (at < 0) return s;
  const d = m.deals[at];
  if (s.sellOns?.[d.uid]) return s;
  const cut = Math.round(d.fee * (1 - SELL_ON_DISCOUNT));
  return {
    ...s,
    sellOns: { ...s.sellOns, [d.uid]: { club: d.from, pct: SELL_ON_PCT } },
    market: { ...m, deals: m.deals.map((x, i) => (i === at ? { ...x, fee: cut } : x)) },
  };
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

/** Throw unless saved sell-on clauses are well formed. */
export function validateSellOns(value: unknown): void {
  if (value === undefined) return;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid sell-on clauses');
  for (const [uid, c] of Object.entries(value as Record<string, { club?: unknown; pct?: unknown }>))
    if (
      !uid ||
      uid.length > 64 ||
      typeof c?.club !== 'string' ||
      !c.club ||
      c.club.length > 400 ||
      !Number.isInteger(c.pct) ||
      (c.pct as number) < 1 ||
      (c.pct as number) > 50
    )
      throw Error('Invalid sell-on clauses');
}

/** One player in three has a release clause in his contract. */
export const hasReleaseClause = (s: Season, uid: string): boolean => hash(s.seed, uid, 'clause') % 3 === 0;

/** The price in k that triggers a release clause: a fifth above the asking price. */
export const releasePrice = (s: Season, p: Starter): number => Math.round((askingPrice(s, p) * 1.2) / 10) * 10;

/** Pay a release clause: the club cannot refuse and no rival can outbid it, but the window must be open. */
export function payReleaseClause(s: Season, uid: string): BidResult {
  const closed = windowGate(s);
  if (closed) return { ok: false, reason: closed };
  const player = s.sides
    .slice(1)
    .flatMap(squadOf)
    .find((p) => p.uid === uid);
  if (!player) return { ok: false, reason: 'Release clauses only work for players at league clubs.' };
  if (!hasReleaseClause(s, uid)) return { ok: false, reason: player.name + ' has no release clause.' };
  return bid(s, me(s), uid, releasePrice(s, player));
}

/** Budget given to a classic-mode club, in k. */
export const CLASSIC_BUDGET = 1e9;

/** Start-of-career money scenarios, in k added to the club's starting budget (or a fixed budget). */
export const SCENARIOS = {
  normal: { label: 'Normal: the usual budget' },
  rich: { label: 'Rich owner: +200m to spend', add: 200000 },
  shoestring: { label: 'Shoestring: only 2m to spend', fixed: 2000 },
} as const;
export type ScenarioKey = keyof typeof SCENARIOS;

/** Apply a money scenario to a new career. Classic mode takes priority and is applied separately. */
export function applyScenario(s: Season, key: ScenarioKey): Season {
  const sc = SCENARIOS[key] as { add?: number; fixed?: number };
  if (sc.add === undefined && sc.fixed === undefined) return s;
  const m = marketOf(s);
  const id = s.sides[0].id;
  const budget = sc.fixed ?? (m.budgets[id] ?? 0) + (sc.add ?? 0);
  return { ...s, market: { ...m, budgets: { ...m.budgets, [id]: budget } } };
}

/** Switch a new career to classic mode: the managed club's money is never short. */
export function makeClassic(s: Season): Season {
  const m = marketOf(s);
  return { ...s, classic: true, market: { ...m, budgets: { ...m.budgets, [s.sides[0].id]: CLASSIC_BUDGET } } };
}
