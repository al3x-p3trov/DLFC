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
 * Weekly career development. Minutes played, coaching, age and the training plan determine
 * fractional ability progress. The remainder is saved, so many small weekly changes accumulate
 * into a rating point without randomness or rounding away development.
 */

import type { ClubSide, Starter } from '../sim/clubs';
import type { Season } from './league';
import { abilityOf } from './playerAbility';
import { FULL_MATCH_MINUTES, hash } from './condition';
import { bestXI, marketOf, staffOf } from './market';
import { fixturesPerMatchday, leagueSchedule, matchdayAt, matchdayCount } from './fixtures';
import { clearSessions, planFactor, SESSION_BOOST, trainingOf, type Intensity, type TeamPlan } from './training';
import type { CareerDivision } from './careerPyramid';

/** Training quality: coaching departments and the manager's schedule affect weekly progress. */
export function trainingQuality(coach: number, assistant: number, intensity: Intensity = 'normal'): number {
  const schedule = intensity === 'light' ? 0.85 : intensity === 'intense' ? 1.15 : 1;
  return schedule * (1 + Math.max(0, coach - 1) * 0.07 + (assistant >= 5 ? 0.2 : assistant >= 3 ? 0.1 : 0));
}

/** Advance one player's ability by one week, using his actual playing time from zero to ninety minutes. */
export function progressPlayer(p: Starter, minutes: number, quality = 1): Starter {
  const a = abilityOf(p);
  const played = Math.max(0, Math.min(1, minutes / FULL_MATCH_MINUTES));
  let delta = 0;
  if (a.age < 22) delta = 0.24 * played * quality;
  else if (a.age < 27) delta = 0.09 * played * quality;
  else if (a.age > 30) {
    const decline = a.age >= 34 ? 0.085 : 0.045;
    delta = (-decline * (1.8 - 0.8 * played)) / Math.max(0.85, quality);
  }
  if (delta === 0 || (delta > 0 && a.current >= a.potential) || (delta < 0 && a.current <= 1)) return p;
  const points = Math.round(((p.development ?? 0) + delta) * 1000);
  const current = Math.max(1, Math.min(a.potential, a.current + Math.trunc(points / 1000)));
  const atLimit = (delta > 0 && current === a.potential) || (delta < 0 && current === 1);
  const development = atLimit ? 0 : (points % 1000) / 1000;
  return { ...p, ...a, current, ovr: current, development };
}

function progressSide(
  side: ClubSide,
  minutes: ReadonlyMap<string, number>,
  quality: number,
  plan: TeamPlan = 'balanced',
  sessions: readonly string[] = [],
): ClubSide {
  let changed = false;
  const progress = (p: Starter) => {
    const extra = sessions.filter((u) => u === p.uid).length;
    const next = progressPlayer(p, minutes.get(p.uid) ?? 0, quality * planFactor(plan, p.role, abilityOf(p).age) * (1 + SESSION_BOOST * extra));
    changed ||= next.current !== p.current;
    return next;
  };
  const progressed = { ...side, starters: side.starters.map(progress), bench: side.bench.map(progress) };
  return changed ? bestXI(progressed) : progressed;
}

/** One inactive division's equivalent matchday, using its best XI as the expected minutes played. */
export function progressInactiveWeek(s: Season, division: CareerDivision, week: number): CareerDivision {
  const count = division.clubs.length;
  if (!count || week >= matchdayCount(count)) return division;
  const perDay = fixturesPerMatchday(count);
  const playing = new Set(
    leagueSchedule(count)
      .slice(week * perDay, (week + 1) * perDay)
      .flat(),
  );
  const clubs = division.clubs.map((side, i) => {
    const minutes = new Map(playing.has(i) ? side.starters.map((p) => [p.uid, FULL_MATCH_MINUTES] as const) : []);
    const staff = staffOf(s, side.id);
    return progressSide(side, minutes, trainingQuality(staff.coach, staff.assistant));
  });
  return { ...division, clubs };
}

/** Advance all active players and the country ladder after a matchday has been fully recorded. */
export function progressMatchday(s: Season, first: number): Season {
  const week = matchdayAt(first, s.sides.length) - 1;
  const start = week * fixturesPerMatchday(s.sides.length);
  const minutes = new Map<string, number>();
  for (const result of s.log.slice(start)) for (const r of result.reports ?? []) minutes.set(r.uid, r.minutes + (minutes.get(r.uid) ?? 0));
  const training = trainingOf(s);
  const sessions = training.sessions && training.sessions.week === week + 1 ? training.sessions.uids : [];
  const sides = s.sides.map((side, i) => {
    const staff = staffOf(s, side.id);
    const managed = i === 0 && !s.unemployed;
    const quality = trainingQuality(staff.coach, staff.assistant, managed ? training.intensity : 'normal');
    return managed ? progressSide(side, minutes, quality, training.plan, sessions) : progressSide(side, minutes, quality);
  });
  const pyramid = s.pyramid && { ...s.pyramid, divisions: s.pyramid.divisions.map((division) => progressInactiveWeek(s, division, week)) };
  const market = marketOf(s);
  const pool = market.pool?.map((p) => progressPlayer(p, 0));
  return clearSessions({ ...s, sides, ...(pyramid ? { pyramid } : {}), market: { ...market, ...(pool ? { pool } : {}) } });
}

/** Advance a footballer's age by a season; older players retire at a deterministic age from 39 to 43. */
export function agePlayer(p: Starter): Starter | undefined {
  const a = abilityOf(p);
  const age = a.age + 1;
  const retirementAge = 39 + (hash(p.uid, 'retirement') % 5);
  return age >= retirementAge ? undefined : { ...p, ...a, age };
}

/** Age the squad. The academy intake will replace any role cover lost through retirement. */
export function ageSide(side: ClubSide): ClubSide {
  const age = (players: Starter[]) => players.map(agePlayer).filter((p): p is Starter => p !== undefined);
  return { ...side, starters: age(side.starters), bench: age(side.bench) };
}
