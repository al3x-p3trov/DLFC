/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { next, record, finish, type Season } from './league';
import { FORMATIONS } from '../sim/config';
import type { Match } from '../sim/match';
import { validateMarket } from './market';
import { validateYouth } from './youth';
import { validateBook, MENTALITIES, FULL_MATCH_MINUTES } from './condition';
export function validateSave(value: Season): Season {
  if (
    value?.version !== 1 ||
    !['3v3', '5v5', '11v11'].includes(value.format) ||
    !Number.isSafeInteger(value.seed) ||
    !Number.isSafeInteger(value.year) ||
    value.year < 1 ||
    !Array.isArray(value.sides) ||
    value.sides.length !== 4 ||
    !Array.isArray(value.log)
  )
    throw Error('Invalid season');
  const ids = new Set<string>();
  const valid = (s: string) => typeof s === 'string' && s.length > 0 && s.length < 180 && !/[<>]/.test(s);
  for (const side of value.sides) {
    if (side.takers !== undefined) {
      const known = new Set([...side.starters, ...side.bench].map((p) => p.uid));
      if (
        !side.takers ||
        typeof side.takers !== 'object' ||
        Object.entries(side.takers).some(([k, v]) => !['penalty', 'freeKick', 'corner'].includes(k) || typeof v !== 'string' || !known.has(v))
      )
        throw Error('Invalid squad');
    }
    const formation = side.formation ?? 1;
    const slots = Number.isInteger(formation) ? FORMATIONS[value.format][formation]?.slots : undefined;
    if (
      !slots ||
      !valid(side.name) ||
      !/^([A-Z0-9]){1,3}$/.test(side.short) ||
      !Array.isArray(side.starters) ||
      side.starters.length !== slots.length ||
      !Array.isArray(side.bench) ||
      side.starters.some((p, i) => p.role !== slots[i].role)
    )
      throw Error('Invalid squad');
    for (const p of [...side.starters, ...side.bench]) {
      if (
        !valid(p.name) ||
        !valid(p.uid) ||
        ids.has(p.uid) ||
        !['GK', 'DEF', 'MID', 'FWD'].includes(p.role) ||
        (p.growth !== undefined && !(Number.isInteger(p.growth) && p.growth >= 0 && p.growth <= 3)) ||
        (p.years !== undefined && !(Number.isInteger(p.years) && p.years >= 0 && p.years <= 5)) ||
        (p.ovr !== undefined && !(Number.isInteger(p.ovr) && p.ovr >= 1 && p.ovr <= 99)) ||
        ![p.speed, p.drain].every((n) => Number.isFinite(n) && n >= 0.8 && n <= 1.2)
      )
        throw Error('Invalid player');
      ids.add(p.uid);
    }
  }
  if (value.unemployed !== undefined && typeof value.unemployed !== 'boolean') throw Error('Invalid job status');
  if (value.board !== undefined) validateBoard(value.board);
  if (value.lastFinish !== undefined && ![0, 1, 2, 3].includes(value.lastFinish)) throw Error('Invalid finish');
  if (value.mentality !== undefined && !MENTALITIES.includes(value.mentality)) throw Error('Invalid tactic');
  const start = validateBook(value.start, ids);
  validateYouth(value.youth, ids);
  validateMarket(value.market, new Set(value.sides.map((x) => x.id)), ids);
  let copy: Season = { ...value, log: [] };
  if (value.start !== undefined) copy.start = start;
  for (const result of value.log) {
    if (
      !Array.isArray(result.goals) ||
      !['play', 'sim', 'holiday'].includes(result.mode) ||
      result.goals.some((g) => !valid(g.name) || ![0, 1].includes(g.team) || !Number.isFinite(g.minute)) ||
      (result.money !== undefined &&
        (!Array.isArray(result.money) || result.money.length !== 2 || !result.money.every((n) => Number.isFinite(n) && Math.abs(n) < 1e7))) ||
      (result.reports !== undefined &&
        (!Array.isArray(result.reports) ||
          result.reports.some(
            (r) =>
              !ids.has(r?.uid) ||
              !Number.isFinite(r.minutes) ||
              r.minutes < 0 ||
              r.minutes > FULL_MATCH_MINUTES ||
              !Number.isInteger(r.yellow) ||
              r.yellow < 0 ||
              r.yellow > 2 ||
              typeof r.red !== 'boolean' ||
              (r.care !== undefined &&
                (![r.care.physio, r.care.coach].every((n) => Number.isInteger(n) && n >= 0 && n <= 5) ||
                  (r.care.load !== undefined && ![-1, 0, 1].includes(r.care.load)))),
          )))
    )
      throw Error('Invalid results');
    copy = record(copy, result);
  }
  return copy;
}
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('dreamfc-league', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('seasons');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function saved(update?: (current?: Season) => Season): Promise<Season | undefined> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('seasons', update ? 'readwrite' : 'readonly');
    const store = tx.objectStore('seasons'),
      req = store.get('active');
    let result: Season | undefined;
    req.onsuccess = () => {
      try {
        result = req.result;
        if (update) {
          result = validateSave(update(result));
          store.put(result, 'active');
        }
      } catch (e) {
        tx.abort();
        reject(e);
      }
    };
    tx.oncomplete = () => {
      database.close();
      resolve(result);
    };
    tx.onabort = () => {
      database.close();
      reject(tx.error);
    };
  });
}
export async function savePlayed(game: Match) {
  await saved((current) => {
    if (!current || next(current).seed !== game.options.seed) throw Error('Season changed');
    return record(current, finish(current, game, 'play'));
  });
}

/** Throw unless a saved board record is well formed. */
function validateBoard(b: NonNullable<Season['board']>): void {
  const int = (n: unknown, lo: number, hi: number) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
  const ok =
    typeof b === 'object' &&
    b !== null &&
    int(b.confidence, 0, 100) &&
    int(b.reputation, 0, 100) &&
    int(b.warnings, 0, 5) &&
    typeof b.press === 'object' &&
    b.press !== null &&
    Object.entries(b.press).every(([k, v]) => int(Number(k), 0, 11) && String(Number(k)) === k && int(v, 0, 2));
  if (!ok) throw Error('Invalid board');
}
