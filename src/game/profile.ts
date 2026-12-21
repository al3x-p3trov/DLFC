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
 * The player screen's numbers. Attributes are the roster's 47 skills (1 to 20); the six card
 * numbers and the overall come from the roster's club-game ratings when it has them, otherwise they
 * are worked out from the attributes. Form and morale are derived from the season's results, so
 * they can never disagree with the saved log. "Today's rating" is the overall adjusted by both.
 */

import { scheduleOf } from './fixtures';
import type { Season } from './league';
import { squadOf } from './market';
import { strength, type Member } from '../sim/clubs';

/** Roster attribute index ranges by group: physical, technical, mental and goalkeeping. */
export const ATTRIBUTE_GROUPS: readonly { name: string; from: number; to: number }[] = [
  { name: 'Physical', from: 0, to: 8 },
  { name: 'Technical', from: 8, to: 22 },
  { name: 'Mental', from: 22, to: 36 },
  { name: 'Goalkeeping', from: 36, to: 47 },
];

/** The six card numbers in order. */
export const SIX = ['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY'] as const;

const avg = (a: number[], idx: number[]): number => Math.round((idx.reduce((t, i) => t + a[i], 0) / idx.length) * 5);
const clamp = (n: number, lo = 1, hi = 99): number => Math.max(lo, Math.min(hi, Math.round(n)));

export interface Card {
  overall: number;
  /** Pace, shooting, passing, dribbling, defending, physical. */
  six: number[];
  /** True when the numbers come from the roster's ratings rather than being worked out. */
  rated: boolean;
}

/** The card for a roster player: the roster's own ratings when present, otherwise derived from attributes. */
export function cardOf(p: Member, fc?: number[]): Card {
  if (fc && fc.length === 7) return { overall: fc[0], six: fc.slice(1), rated: true };
  const a = p[6];
  return {
    overall: strength(p),
    six: [avg(a, [0, 5]), avg(a, [11, 15, 25]), avg(a, [18, 34, 12]), avg(a, [10, 21, 1]), avg(a, [20, 17, 24]), avg(a, [7, 6, 2])].map((n) => clamp(n)),
    rated: false,
  };
}

/** The three positions a player is best at, with familiarity 1 to 20. */
export function bestPositions(p: Member, labels: readonly string[]): { label: string; rating: number }[] {
  return p[7]
    .map((rating, i) => ({ label: labels[i], rating }))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 3);
}

/** A number as seen through scouting fog: `fog` points either way (0 means exact), kept within 1 and `max`. */
export function fogged(value: number, fog: number, max = 20): { low: number; high: number } {
  return { low: clamp(value - fog, 1, max), high: clamp(value + fog, 1, max) };
}

export interface Mood {
  /** 0 to 100: goals in recent matches lift it. */
  form: number;
  /** 0 to 100: results and playing time. */
  morale: number;
  /** The overall adjusted by form and morale. */
  today: number;
}

/** Form, morale and today's rating of a player from the season so far (all 60, 65 and the overall at the start). */
export function moodOf(s: Season, uid: string, overall: number): Mood {
  const side = s.sides.findIndex((x) => squadOf(x).some((p) => p.uid === uid));
  if (side < 0) return { form: 60, morale: 65, today: overall };
  const name = squadOf(s.sides[side]).find((p) => p.uid === uid)!.name;
  const schedule = scheduleOf(s);
  const mine = s.log.filter((r) => (schedule[r.index] as readonly number[]).includes(side)).slice(-5);
  let morale = 65;
  let goals = 0;
  mine.forEach((r, i) => {
    const at = (schedule[r.index] as readonly number[]).indexOf(side);
    const [f, a] = [r.score[at], r.score[1 - at]];
    morale += f > a ? 7 : f < a ? -7 : 0;
    if (i >= mine.length - 3) goals += r.goals.filter((g) => g.team === at && !g.ownGoal && g.name === name).length;
  });
  const recent = mine.slice(-3).map((r) => r.reports?.find((x) => x.uid === uid)?.minutes);
  const played = recent.filter((m) => (m ?? 0) >= 45).length;
  if (recent.some((m) => m !== undefined)) morale += played >= 2 ? 5 : played === 0 ? -8 : 0;
  const form = clamp(60 + goals * 12, 0, 100);
  morale = clamp(morale, 0, 100);
  return { form, morale, today: clamp(overall + Math.round((form - 60) / 10) + Math.round((morale - 65) / 15)) };
}
