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
 * The career calendar starts on the first Saturday in August of each fictional season.
 * Matches take place on Saturdays, with Monday to Friday available for training.
 * The calendar is derived from the season number and league fixture order, so saving and
 * resuming a career cannot move its transfer windows or match dates.
 */

import { fixturesPerMatchday, matchdayAt, matchdayCount, scheduleOf, type ScheduledFixture } from './fixtures';
import type { Season } from './league';

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_YEAR = 2026;

/** The summer (July and August) and winter (January) registration windows. */
export type TransferWindow = 'summer' | 'winter';

/** One week in the career, with dates as UTC timestamps in milliseconds. */
export interface CalendarWeek {
  number: number;
  matchday: number;
  saturday: number;
  trainingDays: readonly number[];
  window?: TransferWindow;
  firstFixture: number;
  fixtures: readonly ScheduledFixture[];
}

/** Window open during a month of the fictional season; 0 is January, 11 is December. */
export function windowForMonth(month: number): TransferWindow | undefined {
  if (month === 6 || month === 7) return 'summer';
  if (month === 0) return 'winter';
  return undefined;
}

/** All weeks and matchdays of the active division, in chronological order. */
export function calendarOf(s: Season): CalendarWeek[] {
  // The Gregorian calendar repeats every 400 years. Relative month and day labels are enough
  // for any career year, including very long saves beyond JavaScript's date range.
  const year = FIRST_YEAR + ((s.year - 1) % 400);
  const august = new Date(Date.UTC(year, 7, 1));
  const firstSaturday = august.getTime() + ((6 - august.getUTCDay() + 7) % 7) * DAY_MS;
  const clubs = s.sides.length;
  const perDay = fixturesPerMatchday(clubs);
  const schedule = scheduleOf(s);
  return Array.from({ length: matchdayCount(clubs) }, (_, index) => {
    const saturday = firstSaturday + index * 7 * DAY_MS;
    const firstFixture = index * perDay;
    return {
      number: index + 1,
      matchday: index + 1,
      saturday,
      trainingDays: Array.from({ length: 5 }, (_, d) => saturday - (5 - d) * DAY_MS),
      window: windowForMonth(new Date(saturday).getUTCMonth()),
      firstFixture,
      fixtures: schedule.slice(firstFixture, firstFixture + perDay),
    };
  });
}

/** The week containing the next fixture; a closed season stays on its last week. */
export function currentWeek(s: Season): CalendarWeek {
  const weeks = calendarOf(s);
  return weeks[Math.min(weeks.length - 1, matchdayAt(s.log.length, s.sides.length) - 1)];
}

/** The registration window open now, if any. */
export function transferWindow(s: Season): TransferWindow | undefined {
  if (s.log.length >= scheduleOf(s).length) return undefined;
  return currentWeek(s).window;
}
