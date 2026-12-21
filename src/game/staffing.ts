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
import { elapsedMatchdays } from './fixtures';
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
    if (d.to !== s.sides[0].id) continue;
    const h = d.kind === 'hire' ? parseHire(d.uid) : undefined;
    if (h) heads[h.role] = h.head;
    if (d.kind === 'sack') delete heads[d.uid as StaffRole];
  }
  return heads;
}

/** Cost in k of an advertisement for a vacancy. */
export const ADVERT_COST = 30;
/** Applicants who answer one advertisement, and how fast: the first at once, then one more each matchday. */
export const MAX_APPLICANTS = 4;

/** The advertisement for a department placed this season, if any. */
export const advertOf = (s: Season, role: PeopleRole): Deal | undefined => marketOf(s).deals.find((d) => d.kind === 'advert' && d.uid === role);

/** Matchdays until the last applicant arrives, or 0 when all have (or nothing is advertised). */
export function applicantsDue(s: Season, role: PeopleRole): number {
  const ad = advertOf(s, role);
  return ad ? Math.max(0, MAX_APPLICANTS - 1 - elapsedMatchdays(s, ad.round)) : 0;
}

/** Severance in k for sacking the head of a department. */
export const severance = (s: Season, role: PeopleRole): number =>
  Math.round(((headsOf(s)[role]?.ability ?? staffOf(s, s.sides[0].id)[role] * 4 - 2) * 5) / 5) * 5;

/** Place an advertisement for a department head; applicants then arrive over the next matchdays. */
export function advertise(s: Season, clubId: string, role: PeopleRole): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  if (!(PEOPLE_ROLES as readonly string[]).includes(role)) return { ok: false, reason: 'No such department.' };
  if (advertOf(s, role)) return { ok: false, reason: 'You have already advertised this job.' };
  if (balance(s, clubId) < ADVERT_COST) return { ok: false, reason: 'Not enough money. An advert costs ' + ADVERT_COST + 'k.' };
  const market = marketOf(s);
  const deal: Deal = { kind: 'advert', uid: role, from: clubId, to: clubId, fee: ADVERT_COST, round: s.log.length };
  return {
    ok: true,
    season: { ...s, market: { ...market, deals: [...market.deals, deal] } },
    message: 'Advertised the ' + JOB_TITLES[role].toLowerCase() + ' job.',
  };
}

/** Sack the head of a department: severance is paid and an interim head (level 1) takes over until you hire. */
export function sack(s: Season, clubId: string, role: PeopleRole): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  if (!(PEOPLE_ROLES as readonly string[]).includes(role)) return { ok: false, reason: 'No such department.' };
  if (staffOf(s, clubId)[role] <= 1 && !headsOf(s)[role]) return { ok: false, reason: 'There is only an interim head in this job.' };
  const fee = severance(s, role);
  if (balance(s, clubId) < fee) return { ok: false, reason: 'Not enough money. Severance is ' + fee + 'k.' };
  const market = marketOf(s);
  const name = headsOf(s)[role]?.name ?? 'the head';
  const deal: Deal = { kind: 'sack', uid: role, from: clubId, to: clubId, fee, round: s.log.length };
  return { ok: true, season: { ...s, market: { ...market, deals: [...market.deals, deal] } }, message: 'Sacked ' + name + ' for ' + fee + 'k.' };
}

/** Applicants who have answered your advertisement so far (none before you advertise). */
export function applicants(s: Season, role: PeopleRole): Candidate[] {
  const ad = advertOf(s, role);
  if (!ad) return [];
  return candidates(s, role).slice(0, Math.min(MAX_APPLICANTS, 1 + elapsedMatchdays(s, ad.round)));
}

/** The four possible candidates for a department this season: a repeatable spread around the current head. */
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
    parsed && (PEOPLE_ROLES as readonly string[]).includes(parsed.role) ? applicants(s, parsed.role as PeopleRole).find((c) => c.id === id) : undefined;
  if (!person) return { ok: false, reason: 'That person has not applied. Advertise the job first.' };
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
