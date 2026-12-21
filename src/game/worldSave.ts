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
 * The saved whole-world career: every country's divisions, the year, and who won what.
 *
 * Idea: the pyramids are small (names and strengths), so they are stored whole and the world
 * carries on exactly where it stopped. Full tables are not kept, only the winners of each year.
 * Everything read back is validated, because storage can hold anything. Read next:
 * {@link parseWorld}, {@link saveWorld}.
 */

import type { WorldSeason } from './cups';
import type { Pyramid } from './pyramid';
import { STORAGE_KEYS, isRecord, keepRecoveryCopy, readJson, remove, writeJson } from './storage';

/** What was won in one country in one year. */
export interface CountryHonours {
  country: string;
  champion: string;
  cup: string;
}
/** One played year. */
export interface YearRecord {
  year: number;
  countries: CountryHonours[];
  continental: string;
}
/** The stored record. */
export interface WorldRecord {
  version: 1;
  /** The next season to play, from 1. */
  year: number;
  pyramids: Pyramid[];
  history: YearRecord[];
}

/** Most past years kept. */
export const MAX_HISTORY = 60;
const text = (v: unknown, max = 80): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

/** Summarise a played year for the history. */
export function honours(year: number, w: WorldSeason): YearRecord {
  return {
    year,
    countries: w.countries.map((c) => ({ country: c.season.country, champion: c.season.champion, cup: w.names[c.cup.winner] })),
    continental: w.names[w.continental.winner],
  };
}

/** Validate anything read from storage. Returns undefined unless it is a record this game could have written. */
export function parseWorld(value: unknown): WorldRecord | undefined {
  if (!isRecord(value) || value.version !== 1) return undefined;
  const { year, pyramids, history } = value;
  if (!Number.isInteger(year) || (year as number) < 1 || (year as number) > 10000 || !Array.isArray(pyramids) || !Array.isArray(history)) return undefined;
  if (pyramids.length < 1 || pyramids.length > 30 || history.length > MAX_HISTORY) return undefined;
  const ids = new Set<string>();
  const countries = new Set<string>();
  for (const p of pyramids) {
    if (!isRecord(p) || !text(p.country) || countries.has(p.country) || !Array.isArray(p.divisions) || p.divisions.length < 1 || p.divisions.length > 8)
      return undefined;
    countries.add(p.country);
    for (const [i, d] of (p.divisions as unknown[]).entries()) {
      if (!isRecord(d) || !text(d.name) || d.tier !== i + 1 || !Array.isArray(d.clubs) || d.clubs.length < 2 || d.clubs.length > 40) return undefined;
      for (const c of d.clubs as unknown[]) {
        if (
          !isRecord(c) ||
          !text(c.id, 120) ||
          !text(c.name) ||
          ids.has(c.id) ||
          typeof c.strength !== 'number' ||
          !Number.isFinite(c.strength) ||
          c.strength < 1 ||
          c.strength > 99 ||
          (c.reserve !== undefined && typeof c.reserve !== 'boolean')
        )
          return undefined;
        ids.add(c.id);
      }
    }
  }
  for (const h of history) {
    if (!isRecord(h) || !Number.isInteger(h.year) || !text(h.continental) || !Array.isArray(h.countries) || h.countries.length > 30) return undefined;
    for (const c of h.countries as unknown[]) if (!isRecord(c) || !text(c.country) || !text(c.champion) || !text(c.cup)) return undefined;
  }
  return value as unknown as WorldRecord;
}

/** Load the saved world, or undefined when there is none (or it fails validation, in which case a recovery copy is kept). */
export function loadWorld(): WorldRecord | undefined {
  const raw = readJson(STORAGE_KEYS.world);
  if (raw === undefined) return undefined;
  const world = parseWorld(raw);
  if (!world) keepRecoveryCopy(STORAGE_KEYS.world);
  return world;
}

/** Save the world, keeping only the newest {@link MAX_HISTORY} years. Returns false when storage refused it. */
export function saveWorld(record: WorldRecord): boolean {
  return writeJson(STORAGE_KEYS.world, { ...record, history: record.history.slice(-MAX_HISTORY) });
}

/** Forget the saved world. */
export function clearWorld(): void {
  remove(STORAGE_KEYS.world);
}
