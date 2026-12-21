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
 * Regional youth ratings: how good a country is at producing young players.
 *
 * Idea: a club's country comes from its id (the roster builds ids from country, division and
 * club), and each country has a youth rating from 1 to 5. A strong youth region gives every
 * child a better chance of high potential; a weak one a smaller chance. The ratings are a
 * game-design judgement about youth development in general, not a claim about any club.
 * Read next: {@link regionOf}, {@link regionBonus}.
 */

/** Youth rating, 1 (weak) to 5 (strong), by country name as it appears in the roster. */
export const YOUTH_RATING: Readonly<Record<string, number>> = {
  England: 4,
  Spain: 5,
  Italy: 4,
  Germany: 5,
  France: 5,
  Netherlands: 4,
  Portugal: 4,
  Belgium: 4,
  Turkey: 3,
  Greece: 2,
  Bulgaria: 2,
};
/** Rating used for a country not listed. */
export const DEFAULT_YOUTH_RATING = 3;

/** Read one part of the roster's country, division and club identity. */
function clubIdPart(clubId: string, part: number): string | undefined {
  if (!clubId.startsWith('club-')) return undefined;
  try {
    const parsed: unknown = JSON.parse(clubId.slice(5));
    return Array.isArray(parsed) && typeof parsed[part] === 'string' ? parsed[part] : undefined;
  } catch {
    return undefined;
  }
}

/** The country a club belongs to, read from its id; undefined for ids that do not name one. */
export const regionOf = (clubId: string): string | undefined => clubIdPart(clubId, 0);

/** The roster division of a club, or undefined for a synthetic identity without one. */
export const divisionOf = (clubId: string): string | undefined => clubIdPart(clubId, 1);

/** The youth rating of a club's country, 1 to 5. */
export const youthRating = (clubId: string): number => {
  const country = regionOf(clubId);
  return (country && YOUTH_RATING[country]) || DEFAULT_YOUTH_RATING;
};

/** Potential points a region adds to (or takes from) every child: two per rating point away from 3. */
export const regionBonus = (clubId: string): number => (youthRating(clubId) - DEFAULT_YOUTH_RATING) * 2;
