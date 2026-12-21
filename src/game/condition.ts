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
 * Squad condition across a season: fitness, injuries, suspensions and the manager's tactic.
 *
 * Idea: a match changes each player a little (tiredness, cautions, knocks). Before the next
 * fixture those changes are turned back into the two numbers the match engine already
 * understands, `speed` and `drain` on a {@link Starter}, and unavailable players are replaced
 * from the bench. The engine itself is untouched, so the original balance is preserved.
 *
 * Everything here is pure and deterministic: injuries come from a hash of the season seed,
 * fixture and player, never from `Math.random`, so a simulated, holiday or played fixture with
 * the same inputs always yields the same knocks. Read next: {@link applyReport} and
 * {@link availableSide}.
 */

import type { ClubSide, Starter } from '../sim/clubs';

/** Length of a full match in match minutes. */
export const FULL_MATCH_MINUTES = 90;
/** Yellow cards that earn a one-match ban (a common league rule; clubs reset after the ban). */
export const YELLOWS_FOR_BAN = 5;
/** Longest injury, in matches. */
export const MAX_INJURY_MATCHES = 8;

/** The manager's overall approach. It nudges {@link Starter} values within the engine's 0.8 to 1.2 bounds. */
export type Mentality = 'defensive' | 'balanced' | 'attacking';
export const MENTALITIES: readonly Mentality[] = ['defensive', 'balanced', 'attacking'];

/** What one player's season has done to them. `fitness` is 0 (spent) to 100 (fresh). */
export interface Condition {
  fitness: number;
  /** Matches still to be missed through injury. */
  injured: number;
  /** Matches still to be missed through suspension. */
  banned: number;
  /** Yellow cards counted towards the next ban. */
  yellows: number;
}

/** What one player did in one match; produced from the finished {@link Match} and stored in the result. */
export interface PlayerReport {
  uid: string;
  /** Match minutes on the pitch, 0 to {@link FULL_MATCH_MINUTES}. */
  minutes: number;
  yellow: number;
  red: boolean;
  /** Club physio and coach levels (0 to 5) when the match was played; absent means none. */
  care?: { physio: number; coach: number; /** Training load: -1 light, 0 normal, 1 intense. */ load?: number };
}

/** Condition by club player uid. Players missing from the record are fresh and available. */
export type ConditionBook = Record<string, Condition>;

export const FRESH: Readonly<Condition> = { fitness: 100, injured: 0, banned: 0, yellows: 0 };

/** Condition of a player, defaulting to fresh. Returns a copy. */
export function conditionOf(book: ConditionBook | undefined, uid: string): Condition {
  return { ...FRESH, ...book?.[uid] };
}

/** A player can play when neither injured nor suspended. */
export function isAvailable(c: Condition): boolean {
  return c.injured <= 0 && c.banned <= 0;
}

/** Deterministic 32-bit hash of the inputs, used instead of random numbers so replays agree. */
export function hash(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of parts.join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Chance (0 to 1) that a player is injured in a match. More minutes and lower fitness raise it;
 * a fresh player on a full match is hurt about 4% of the time.
 */
export function injuryChance(minutes: number, fitness: number): number {
  const exposure = Math.max(0, Math.min(1, minutes / FULL_MATCH_MINUTES));
  const tiredness = 1 + (100 - Math.max(0, Math.min(100, fitness))) / 50;
  return 0.04 * exposure * tiredness;
}

/** Fitness after a match: minutes tire a player, and the days between matches give some back. */
export function fitnessAfter(fitness: number, minutes: number): number {
  const tired = (minutes / FULL_MATCH_MINUTES) * 22;
  const rested = minutes > 0 ? 9 : 14;
  return Math.max(0, Math.min(100, Math.round(fitness - tired + rested)));
}

/**
 * Apply one finished match to the squad's condition. Bans and injuries from earlier rounds count
 * down by one for every match the player's club played, so only players the report lists are
 * updated here; use {@link tickAbsences} for the rest of the squad.
 *
 * @param seed identifies the fixture, so the injury roll is repeatable
 * @returns a new book; the input is not changed
 */
export function applyReport(book: ConditionBook, reports: PlayerReport[], seed: number): ConditionBook {
  return updateCondition({ ...book }, reports, seed);
}

/** Advance a condition book owned by the caller, avoiding a full league-wide copy for each fixture. */
export function updateCondition(out: ConditionBook, reports: PlayerReport[], seed: number): ConditionBook {
  for (const r of reports) {
    const before = conditionOf(out, r.uid);
    const after: Condition = { ...before };
    const physio = Math.max(0, Math.min(5, r.care?.physio ?? 0)),
      coach = Math.max(0, Math.min(5, r.care?.coach ?? 0)),
      load = Math.max(-1, Math.min(1, r.care?.load ?? 0));
    // A suspension or injury already being served is one match closer to ending.
    after.banned = Math.max(0, before.banned - 1);
    after.injured = Math.max(0, before.injured - 1);
    if (r.minutes > 0) {
      after.fitness = Math.max(0, Math.min(100, fitnessAfter(before.fitness, r.minutes) + coach - 2 * load));
      const roll = (hash(seed, r.uid, 'injury') % 10000) / 10000;
      // Each physio level removes 8% of the injury chance; levels 4 and 5 also shorten the knock by a match.
      if (roll < injuryChance(r.minutes, before.fitness) * (1 - 0.08 * physio) * (1 + 0.25 * load)) {
        after.injured = Math.max(1, 1 + (hash(seed, r.uid, 'length') % MAX_INJURY_MATCHES) - (physio >= 4 ? 1 : 0));
      }
    } else {
      after.fitness = Math.max(0, Math.min(100, fitnessAfter(before.fitness, 0) + coach - 2 * load));
    }
    if (r.red) {
      after.banned = Math.max(after.banned, 1);
    } else {
      after.yellows += r.yellow;
      if (after.yellows >= YELLOWS_FOR_BAN) {
        after.yellows -= YELLOWS_FOR_BAN;
        after.banned = Math.max(after.banned, 1);
      }
    }
    out[r.uid] = after;
  }
  return out;
}

/** Every player of the club has a report, so absences and fitness keep moving for unused players too. */
export function reportsFor(side: ClubSide, played: Map<string, PlayerReport>): PlayerReport[] {
  return [...side.starters, ...side.bench].map((p) => played.get(p.uid) ?? { uid: p.uid, minutes: 0, yellow: 0, red: false });
}

/**
 * Match-engine multipliers for a player's fitness: a tired player is a little slower and tires faster.
 * Results stay inside the 0.8 to 1.2 range the engine and the save validator accept.
 */
export function fitnessEffect(fitness: number): { speed: number; drain: number } {
  const lack = (100 - Math.max(0, Math.min(100, fitness))) / 100;
  return { speed: 1 - lack * 0.08, drain: 1 + lack * 0.25 };
}

/** Small role-based nudges for the manager's mentality. Attackers run more when attacking; defenders hold when defending. */
export function mentalityEffect(mentality: Mentality, role: Starter['role']): { speed: number; drain: number } {
  if (mentality === 'attacking') return role === 'FWD' || role === 'MID' ? { speed: 1.01, drain: 1.06 } : { speed: 1, drain: 1.03 };
  if (mentality === 'defensive') return role === 'DEF' || role === 'GK' ? { speed: 1.01, drain: 0.97 } : { speed: 1, drain: 0.97 };
  return { speed: 1, drain: 1 };
}

const clampRange = (n: number) => Math.max(0.8, Math.min(1.2, n));

/** One starter with fitness and mentality applied, kept inside the engine's bounds. */
export function adjust(p: Starter, c: Condition, mentality: Mentality): Starter {
  const f = fitnessEffect(c.fitness),
    m = mentalityEffect(mentality, p.role);
  // Current ability gives a small, bounded live-match effect alongside the roster's pace and stamina.
  const ability = ((p.current ?? p.ovr ?? 50) - 50) / 100;
  return { ...p, speed: clampRange(p.speed * f.speed * m.speed * (1 + ability * 0.08)), drain: clampRange(p.drain * f.drain * m.drain * (1 - ability * 0.1)) };
}

/**
 * The side that will take the field: unavailable starters are swapped for the best available
 * bench player in the same role (bench order is the club's ranking), and fitness and mentality
 * are applied. If nobody of that role is free the unavailable player still plays, because the
 * match engine needs a full lineup; {@link missingCover} reports this so the UI can warn.
 */
export function availableSide(side: ClubSide, book: ConditionBook | undefined, mentality: Mentality = 'balanced'): ClubSide {
  const bench = [...side.bench];
  const starters = side.starters.map((s) => {
    if (isAvailable(conditionOf(book, s.uid))) return s;
    const at = bench.findIndex((b) => b.role === s.role && isAvailable(conditionOf(book, b.uid)));
    if (at < 0) return s;
    const [cover] = bench.splice(at, 1);
    bench.push(s);
    return cover;
  });
  return {
    ...side,
    starters: starters.map((p) => adjust(p, conditionOf(book, p.uid), mentality)),
    bench: bench.map((p) => adjust(p, conditionOf(book, p.uid), 'balanced')),
  };
}

/** Roles where an unavailable starter could not be replaced. Empty means the lineup is fully legal. */
export function missingCover(side: ClubSide, book: ConditionBook | undefined): Starter['role'][] {
  return availableSide(side, book)
    .starters.filter((p) => !isAvailable(conditionOf(book, p.uid)))
    .map((p) => p.role);
}

/** Validate a stored book: unknown shapes throw so a corrupted save is refused rather than half-applied. */
export function validateBook(value: unknown, knownUids: ReadonlySet<string>): ConditionBook {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid condition');
  for (const [uid, c] of Object.entries(value as Record<string, Condition>)) {
    const ok = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
    if (!knownUids.has(uid) || !c || !ok(c.fitness, 100) || !ok(c.injured, MAX_INJURY_MATCHES) || !ok(c.banned, 10) || !ok(c.yellows, YELLOWS_FOR_BAN))
      throw Error('Invalid condition');
  }
  return value as ConditionBook;
}
