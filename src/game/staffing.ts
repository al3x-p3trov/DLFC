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
 * Named staff. The people departments (physio, fitness coach, assistant manager, chief scout) are
 * run by a head with an ability from 1 to 20; the department level, which drives every effect in
 * the game, is the ability divided by four, rounded up. Each season four candidates are
 * available per department, the same four every time the same save is opened. Hiring one costs a
 * signing fee and replaces the head, but only for a better one.
 */

import { hash } from './condition';
import type { Season } from './league';
import { balance, levelOfAbility, marketOf, parseHire, staffOf, upgradeCost, type BidResult, type Deal, type Head, type StaffRole } from './market';

/** The departments run by a named person. The others (academy, stadium, training) are facilities. */
export const PEOPLE_ROLES = ['physio', 'coach', 'assistant', 'scout'] as const satisfies readonly StaffRole[];
export type PeopleRole = (typeof PEOPLE_ROLES)[number];

/** The job title shown for a people department. */
export const JOB_TITLES: Record<PeopleRole, string> = {
  physio: 'Head physio',
  coach: 'Fitness coach',
  assistant: 'Assistant manager',
  scout: 'Chief scout',
};

const FIRST = ['Marco', 'Elias', 'Tomas', 'Ivan', 'Pedro', 'Luca', 'Jonas', 'Mateo', 'Stefan', 'Rui', 'Anton', 'Kemal', 'Hugo', 'Niko', 'Felix', 'Omar'];
const LAST = [
  'Varga',
  'Moreau',
  'Lindqvist',
  'Costa',
  'Petrov',
  'Haas',
  'Ricci',
  'Santos',
  'Novak',
  'Dubois',
  'Keller',
  'Alonso',
  'Berg',
  'Marin',
  'Fischer',
  'Duran',
];

/** Someone available to hire. `id` is what the hire deal stores. */
export interface Candidate {
  id: string;
  role: PeopleRole;
  name: string;
  ability: number;
  /** The department level this person would give. */
  level: number;
  /** Signing fee in k. */
  fee: number;
}

/** Signing fee in k for a head of this ability. */
export const hiringFee = (ability: number): number => Math.round((upgradeCost(levelOfAbility(ability)) * 0.9 + ability * 10) / 10) * 10;

/** The current heads of the managed club's people departments, from earlier summers and this season's hires. */
export function headsOf(s: Season): Partial<Record<StaffRole, Head>> {
  const m = marketOf(s);
  const heads = { ...m.heads };
  for (const d of m.deals) {
    const h = d.kind === 'hire' && d.to === s.sides[0].id ? parseHire(d.uid) : undefined;
    if (h) heads[h.role] = h.head;
  }
  return heads;
}

/** The four candidates for a department this season: a repeatable spread around the current head. */
export function candidates(s: Season, role: PeopleRole): Candidate[] {
  const level = staffOf(s, s.sides[0].id)[role];
  const base = headsOf(s)[role]?.ability ?? level * 4 - 2;
  return [-3, 1, 3, 6].map((offset, i) => {
    const jitter = hash(s.seed, s.year, role, i, 'cand') % 3;
    const ability = Math.max(1, Math.min(20, base + offset + jitter));
    const name = FIRST[hash(s.seed, s.year, role, i, 'first') % FIRST.length] + ' ' + LAST[hash(s.seed, s.year, role, i, 'last') % LAST.length];
    return { id: `${role}|${ability}|${name}`, role, name, ability, level: levelOfAbility(ability), fee: hiringFee(ability) };
  });
}

/** Hire one of this season's candidates as the head of a department. */
export function hire(s: Season, clubId: string, id: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const parsed = parseHire(id);
  const person =
    parsed && (PEOPLE_ROLES as readonly string[]).includes(parsed.role) ? candidates(s, parsed.role as PeopleRole).find((c) => c.id === id) : undefined;
  if (!person) return { ok: false, reason: 'That person is not available.' };
  if (marketOf(s).deals.some((d) => d.kind === 'hire' && d.uid === id)) return { ok: false, reason: 'Already hired.' };
  if (person.level <= staffOf(s, clubId)[person.role])
    return { ok: false, reason: 'No improvement on your current ' + JOB_TITLES[person.role].toLowerCase() + '.' };
  if (balance(s, clubId) < person.fee) return { ok: false, reason: 'Not enough money. The fee is ' + person.fee + 'k.' };
  const market = marketOf(s);
  const deal: Deal = { kind: 'hire', uid: id, from: clubId, to: clubId, fee: person.fee, round: s.log.length };
  return {
    ok: true,
    season: { ...s, market: { ...market, deals: [...market.deals, deal] } },
    message: 'Hired ' + person.name + ' as ' + JOB_TITLES[person.role].toLowerCase() + '.',
  };
}
