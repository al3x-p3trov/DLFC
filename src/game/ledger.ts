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
 * The money ledger of the managed club: every movement of money this season, derived from the
 * played fixtures and the deal list, so it can never disagree with the budget. The income and
 * expenditure screens group the same entries by category.
 */

import { matchdayAt, scheduleOf } from './fixtures';
import type { Season } from './league';
import {
  ADDON_GAMES,
  appearancesSince,
  balance,
  FACILITIES,
  paymentsOf,
  fixtureNet,
  groundsIncome,
  parseGround,
  marketOf,
  staffOf,
  STAFF_LABELS,
  type Deal,
  type StaffRole,
} from './market';
import { squadOf } from './market';

/** Win and draw bonuses paid per fixture, in k (see `fixtureNet`). */
const bonusOf = (goalsFor: number, goalsAgainst: number): number => (goalsFor > goalsAgainst ? 150 : goalsFor === goalsAgainst ? 60 : 0);

export const INCOME_CATEGORIES = ['Gate and sponsors', 'Result bonuses', 'Player sales', 'Loan fees received', 'Bank loans', 'Club grounds'] as const;
export const EXPENSE_CATEGORIES = [
  'Player signings',
  'Loan fees',
  'Free signings',
  'Contract renewals',
  'Staff upgrades',
  'Stadium building',
  'Staff hiring',
  'Scouting',
  'Bank repayments',
  'Grounds building',
  'Sell-on fees',
] as const;
export type LedgerCategory = (typeof INCOME_CATEGORIES)[number] | (typeof EXPENSE_CATEGORIES)[number];

/** One movement of money. `amount` is positive for income and negative for spending, in k. */
export interface LedgerEntry {
  /** Fixtures played when it happened; 0 is pre-season. */
  round: number;
  category: LedgerCategory;
  label: string;
  amount: number;
}

/** A category with its total and the entries behind it. */
export interface LedgerGroup {
  category: LedgerCategory;
  total: number;
  items: LedgerEntry[];
}

const dealEntry = (s: Season, d: Deal, names: Map<string, string>): LedgerEntry | undefined => {
  const me = s.sides[0].id;
  const who = names.get(d.uid) ?? 'a player';
  const role = STAFF_LABELS[d.uid as StaffRole] ?? d.uid;
  const spend = (category: LedgerCategory, label: string): LedgerEntry | undefined =>
    d.to === me ? { round: d.round, category, label, amount: -d.fee } : undefined;
  switch (d.kind) {
    case 'transfer':
      return d.to === me
        ? { round: d.round, category: 'Player signings', label: 'Signed ' + who, amount: -d.fee }
        : d.from === me
          ? { round: d.round, category: 'Player sales', label: 'Sold ' + who, amount: d.fee }
          : undefined;
    case 'loan':
      return d.to === me
        ? { round: d.round, category: 'Loan fees', label: 'Loaned in ' + who, amount: -d.fee }
        : d.from === me
          ? { round: d.round, category: 'Loan fees received', label: 'Loaned out ' + who, amount: d.fee }
          : undefined;
    case 'free':
      return spend('Free signings', 'Free signing: ' + who);
    case 'renewal':
      return spend('Contract renewals', 'Renewed ' + who);
    case 'staff':
      return d.uid === 'stadium'
        ? spend('Stadium building', 'Stadium extension' + (d.section ? ': ' + d.section + ' stand' : ''))
        : spend('Staff upgrades', 'Upgrade: ' + role);
    case 'hire':
      return spend('Staff hiring', 'Hired ' + (d.uid.split('|')[2] ?? 'staff'));
    case 'advert':
      return spend('Staff hiring', 'Advert: ' + role);
    case 'sack':
      return spend('Staff hiring', 'Severance: ' + role);
    case 'scout':
      return spend('Scouting', 'Scouting: ' + who);
    case 'ground':
      return spend('Grounds building', 'Built: ' + FACILITIES[parseGround(d.uid)?.kind ?? 'carpark'].name);
    case 'sellon':
      return spend('Sell-on fees', 'Sell-on share for ' + who);
    case 'borrow':
      return { round: d.round, category: 'Bank loans', label: 'Bank loan', amount: d.fee };
    case 'repay':
      return spend('Bank repayments', 'Repaid the bank');
  }
};

/** Every movement of money this season, oldest first. */
export function ledgerOf(s: Season): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  const names = new Map(s.sides.flatMap((x) => squadOf(x)).map((p) => [p.uid, p.name]));
  const schedule = scheduleOf(s);
  const me = s.sides[0];
  const staff = staffOf(s, me.id);
  s.log.forEach((r, i) => {
    const pair: readonly number[] = schedule[r.index];
    const at = pair.indexOf(0);
    if (at < 0) return;
    const gf = r.score[at];
    const ga = r.score[1 - at];
    const net = r.money?.[at] ?? fixtureNet(me, staff, gf, ga);
    const bonus = Math.min(net, bonusOf(gf, ga));
    const day = matchdayAt(r.index, s.sides.length);
    out.push({ round: i + 1, category: 'Gate and sponsors', label: 'Matchday ' + day, amount: net - bonus });
    if (bonus) out.push({ round: i + 1, category: 'Result bonuses', label: 'Matchday ' + day + (gf > ga ? ' win' : ' draw'), amount: bonus });
  });
  for (const g of groundsIncome(s)) out.push({ round: g.round, category: 'Club grounds', label: g.label, amount: g.amount });
  for (const d of marketOf(s).deals) {
    const e = dealEntry(s, d, names);
    if (!e) continue;
    if (d.kind === 'transfer' && d.addon) {
      const sign = Math.sign(e.amount);
      out.push({ ...e, label: e.label + ' (add-on due later)', amount: sign * (d.fee - d.addon) });
      const games = appearancesSince(s, d);
      if (games.length >= ADDON_GAMES) out.push({ ...e, round: games[ADDON_GAMES - 1] + 1, label: e.label + ' (add-on paid)', amount: sign * d.addon });
    } else if (d.kind === 'transfer' && d.plan) {
      const sign = Math.sign(e.amount);
      for (const [k, part] of paymentsOf(d).entries()) {
        if (part.round > s.log.length) continue;
        out.push({
          ...e,
          round: part.round,
          label: e.label + (k ? ' (instalment ' + (k + 1) + ' of ' + d.plan + ')' : ' (instalment 1 of ' + d.plan + ')'),
          amount: sign * part.amount,
        });
      }
    } else out.push(e);
  }
  return out.sort((a, b) => a.round - b.round);
}

/** Entries grouped by category (largest total first), for the income or expenditure screen. */
export function ledgerGroups(entries: readonly LedgerEntry[], income: boolean): LedgerGroup[] {
  const wanted: readonly string[] = income ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const groups = wanted.map((c): LedgerGroup => {
    const items = entries.filter((e) => e.category === c);
    return { category: c as LedgerCategory, total: items.reduce((a, e) => a + Math.abs(e.amount), 0), items };
  });
  return groups.filter((g) => g.items.length).sort((a, b) => b.total - a.total);
}

/** Total income and total expenditure of a set of entries, both as positive numbers. */
export const ledgerTotals = (entries: readonly LedgerEntry[]): { income: number; spent: number } => ({
  income: entries.filter((e) => e.amount > 0).reduce((a, e) => a + e.amount, 0),
  spent: entries.filter((e) => e.amount < 0).reduce((a, e) => a - e.amount, 0),
});

/** The budget the season started with: current balance minus every movement. */
export const openingBalance = (s: Season): number => balance(s, s.sides[0].id) - ledgerOf(s).reduce((a, e) => a + e.amount, 0);
