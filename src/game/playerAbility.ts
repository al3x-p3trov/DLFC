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
 * Career ages and ability are invented from the player ID and existing game rating. This is
 * stable across saves and searches and does not infer a real person's age or development ability.
 */

import { strength, type ClubSide, type Member, type Starter } from '../sim/clubs';
import { hash } from './condition';

/** Career ages and current and potential ability, in years and 1–99 rating points. */
export interface Ability {
  age: number;
  current: number;
  potential: number;
}

const clamp = (n: number) => Math.max(1, Math.min(99, Math.round(n)));

/** Current ability, falling back to the original overall rating of a pre-ability player. */
export const currentAbility = (p: Starter): number => p.current ?? p.ovr ?? 50;

/** A repeatable age distribution with most players in their twenties. */
export function generatedAge(uid: string): number {
  const group = hash(uid, 'age group') % 100;
  const offset = hash(uid, 'age offset');
  if (group < 8) return 16 + (offset % 4);
  if (group < 28) return 20 + (offset % 3);
  if (group < 72) return 23 + (offset % 7);
  if (group < 93) return 30 + (offset % 5);
  return 35 + (offset % 4);
}

/** Potential derived from age and CA: youngsters can have more headroom than established players. */
export function generatedPotential(uid: string, age: number, current: number): number {
  const range = age < 20 ? [8, 24] : age < 23 ? [5, 18] : age < 27 ? [2, 10] : age <= 30 ? [0, 4] : [0, 1];
  return clamp(current + range[0] + (hash(uid, 'potential') % (range[1] - range[0] + 1)));
}

/** Ability of a saved player, filling any absent values from the same deterministic defaults. */
export function abilityOf(p: Starter): Ability {
  const age = p.age ?? generatedAge(p.uid);
  const current = currentAbility(p);
  return { age, current, potential: p.potential ?? generatedPotential(p.uid, age, current) };
}

/** Ability of a player in the roster before he has joined the saved career. */
export function memberAbility(p: Member): Ability {
  const age = generatedAge(p[0]);
  const current = strength(p);
  return { age, current, potential: generatedPotential(p[0], age, current) };
}

/** Persist the invented fields on a career player. Existing stored values win over defaults. */
export function initializeAbility(p: Starter): Starter {
  const ability = abilityOf(p);
  return { ...p, ...ability, ovr: ability.current };
}

/** Change the player's ability and its compatible overall mirror together. */
export function withCurrentAbility(p: Starter, current: number): Starter {
  const next = clamp(current);
  const ability = abilityOf(p);
  return { ...p, ...ability, current: next, ovr: next, potential: Math.max(ability.potential, next) };
}

/** Update a club's tier and the valuations of its registered players together. */
export function withClubTier(side: ClubSide, tier: number): ClubSide {
  const update = (p: Starter): Starter => ({ ...p, leagueTier: tier });
  return { ...side, leagueTier: tier, starters: side.starters.map(update), bench: side.bench.map(update) };
}

/** Invalid or contradictory stored ability fields are rejected before migration fills missing ones. */
export function validAbility(p: Starter): boolean {
  const rating = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 99;
  return (
    (p.age === undefined || (Number.isInteger(p.age) && p.age >= 14 && p.age <= 60)) &&
    (p.current === undefined || rating(p.current)) &&
    (p.potential === undefined || (rating(p.potential) && p.potential >= currentAbility(p))) &&
    (p.current === undefined || p.ovr === undefined || p.current === p.ovr) &&
    (p.development === undefined || (Number.isFinite(p.development) && Math.abs(p.development) < 1)) &&
    (p.leagueTier === undefined || (Number.isInteger(p.leagueTier) && p.leagueTier >= 1 && p.leagueTier <= 5))
  );
}
