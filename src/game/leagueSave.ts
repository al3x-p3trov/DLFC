/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { next, record, recordMatchday, finish, type Season } from './league';
import { decodeSeason, encodeSeason, type CompactSeason } from './leagueCodec';
import { FORMATIONS } from '../sim/config';
import type { Match } from '../sim/match';
import { MAX_SQUAD_SIZE, validateMarket } from './market';
import { validateLineups, validateRanks } from './lineups';
import { validateClubLife } from './clubLife';
import { validateSellOns } from './finance';
import { careerClubs } from './careerPyramid';
import { scoutMode } from './scouting';
import { MAX_LEAGUE_CLUBS, MIN_LEAGUE_CLUBS, scheduleOf } from './fixtures';
import { stadiumNameOf, ticketPriceOf } from './clubInfo';
import { initializeAbility, validAbility, withClubTier } from './playerAbility';
import type { ClubSide } from '../sim/clubs';
import { validateYouth } from './youth';
import { validateBook, MENTALITIES, FULL_MATCH_MINUTES } from './condition';
export function validateSave(raw: Season | CompactSeason): Season {
  if (raw?.version !== 2) throw Error('This career save is incompatible with version 2. Start a new career or restore a version 2 backup.');
  const value = 'reportUids' in raw ? decodeSeason(raw) : raw;
  if (
    !['3v3', '5v5', '11v11'].includes(value.format) ||
    !Number.isSafeInteger(value.seed) ||
    !Number.isSafeInteger(value.year) ||
    value.year < 1 ||
    !Array.isArray(value.sides) ||
    value.sides.length < MIN_LEAGUE_CLUBS ||
    value.sides.length > MAX_LEAGUE_CLUBS ||
    new Set(value.sides.map((side) => side?.id)).size !== value.sides.length ||
    !Array.isArray(value.log)
  )
    throw Error('Invalid season');
  const ids = new Set<string>();
  const valid = (s: string) => typeof s === 'string' && s.length > 0 && s.length < 180 && !/[<>]/.test(s);
  if (value.pyramid !== undefined) {
    const p = value.pyramid;
    if (
      !p ||
      !valid(p.country) ||
      !Array.isArray(p.divisions) ||
      p.divisions.length > 5 ||
      p.divisions.length < 2 ||
      new Set(p.divisions.map((d) => d?.tier)).size !== p.divisions.length ||
      new Set(p.divisions.map((d) => d?.name)).size !== p.divisions.length ||
      !p.divisions.some((d) => d?.tier === p.activeTier)
    )
      throw Error('Invalid career pyramid');
    for (const d of p.divisions) {
      if (
        !d ||
        !valid(d.name) ||
        !Number.isInteger(d.tier) ||
        d.tier < 1 ||
        d.tier > 5 ||
        !Array.isArray(d.clubs) ||
        (d.tier === p.activeTier ? d.clubs.length !== 0 : d.clubs.length < MIN_LEAGUE_CLUBS || d.clubs.length > MAX_LEAGUE_CLUBS)
      )
        throw Error('Invalid career pyramid');
    }
  }
  const clubs = careerClubs(value);
  if (new Set(clubs.map((side) => side?.id)).size !== clubs.length) throw Error('Duplicate club');
  for (const side of clubs) {
    if (!side || !valid(side.id) || !Array.isArray(side.starters) || !Array.isArray(side.bench)) throw Error('Invalid squad');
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
      (side.leagueTier !== undefined && (!Number.isInteger(side.leagueTier) || side.leagueTier < 1 || side.leagueTier > 5)) ||
      (side.reserve !== undefined && typeof side.reserve !== 'boolean') ||
      side.starters.length + side.bench.length > MAX_SQUAD_SIZE ||
      (side.stadiumName !== undefined && !valid(side.stadiumName)) ||
      (side.ticketPrice !== undefined && !(Number.isInteger(side.ticketPrice) && side.ticketPrice >= 1 && side.ticketPrice <= 500)) ||
      !/^([A-Z0-9]){1,3}$/.test(side.short) ||
      !Array.isArray(side.starters) ||
      side.starters.length !== slots.length ||
      !Array.isArray(side.bench)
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
        !validAbility(p) ||
        (p.ovr !== undefined && !(Number.isInteger(p.ovr) && p.ovr >= 1 && p.ovr <= 99)) ||
        ![p.speed, p.drain].every((n) => Number.isFinite(n) && n >= 0.8 && n <= 1.2)
      )
        throw Error('Invalid player');
      ids.add(p.uid);
    }
  }
  if (value.unemployed !== undefined && typeof value.unemployed !== 'boolean') throw Error('Invalid job status');
  if (value.board !== undefined) validateBoard(value.board, scheduleOf(value).length);
  validateLineups(value.lineups, value.format);
  validateRanks(value.ranks);
  validateClubLife(value);
  validateSellOns(value.sellOns);
  if (value.classic !== undefined && typeof value.classic !== 'boolean') throw Error('Invalid classic flag');
  if (value.captain !== undefined && (typeof value.captain !== 'string' || value.captain.length === 0 || value.captain.length > 64))
    throw Error('Invalid captain');
  const lastLeagueSize = value.lastLeagueSize ?? value.sides.length;
  if (
    !Number.isInteger(lastLeagueSize) ||
    lastLeagueSize < MIN_LEAGUE_CLUBS ||
    lastLeagueSize > MAX_LEAGUE_CLUBS ||
    (value.lastFinish !== undefined && (!Number.isInteger(value.lastFinish) || value.lastFinish < 0 || value.lastFinish >= lastLeagueSize)) ||
    (value.lastTier !== undefined && (!Number.isInteger(value.lastTier) || value.lastTier < 1 || value.lastTier > 5))
  )
    throw Error('Invalid finish');
  if (value.mentality !== undefined && !MENTALITIES.includes(value.mentality)) throw Error('Invalid tactic');
  const market = validateMarket(value.market, new Set(clubs.map((x) => x.id)), ids);
  const known = new Set([...ids, ...(market?.pool ?? []).map((p) => p.uid)]);
  const start = validateBook(value.start, known);
  validateYouth(value.youth, known);
  if (value.scoutMode !== undefined && !['normal', 'fast', 'complete'].includes(value.scoutMode)) throw Error('Invalid scouting mode');
  const prepare = (side: ClubSide, tier: number): ClubSide =>
    withClubTier(
      {
        ...side,
        starters: side.starters.map(initializeAbility),
        bench: side.bench.map(initializeAbility),
        stadiumName: stadiumNameOf(side),
        ticketPrice: ticketPriceOf(side),
      },
      tier,
    );
  const activeTier = value.pyramid?.activeTier ?? value.sides[0].leagueTier ?? 1;
  const sides = value.sides.map((side) => prepare(side, activeTier));
  let copy: Season = { ...value, sides, log: [], scoutMode: scoutMode(value) };
  if (value.pyramid)
    copy.pyramid = { ...value.pyramid, divisions: value.pyramid.divisions.map((d) => ({ ...d, clubs: d.clubs.map((side) => prepare(side, d.tier)) })) };
  if (market?.pool) copy.market = { ...market, pool: market.pool.map((p) => ({ ...initializeAbility(p), leagueTier: p.leagueTier ?? activeTier })) };
  if (market?.scoutMode !== undefined) {
    const { scoutMode: _legacy, ...rest } = copy.market ?? market;
    void _legacy;
    copy.market = rest;
  }
  if (value.start !== undefined) copy.start = start;
  for (const result of value.log) {
    if (
      !Array.isArray(result.goals) ||
      !['play', 'sim', 'holiday'].includes(result.mode) ||
      result.goals.some((g) => !g || !valid(g.name) || ![0, 1].includes(g.team) || !Number.isFinite(g.minute) || typeof g.ownGoal !== 'boolean') ||
      (result.money !== undefined &&
        (!Array.isArray(result.money) || result.money.length !== 2 || !result.money.every((n) => Number.isFinite(n) && Math.abs(n) < 1e7))) ||
      (result.reports !== undefined &&
        (!Array.isArray(result.reports) ||
          result.reports.some(
            (r) =>
              !known.has(r?.uid) ||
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
export async function saved(update?: (current?: Season) => Season, replace = false): Promise<Season | undefined> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('seasons', update ? 'readwrite' : 'readonly');
    const store = tx.objectStore('seasons'),
      req = store.get('active');
    let result: Season | undefined;
    req.onsuccess = () => {
      try {
        result = req.result === undefined || replace ? undefined : validateSave(req.result);
        if (update) {
          result = validateSave(update(result));
          store.put(encodeSeason(result), 'active');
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
/** Replace a career after the player has approved replacing an earlier save, even an incompatible one. */
export async function replaceSaved(season: Season): Promise<Season> {
  return (await saved(() => season, true))!;
}

export async function savePlayed(game: Match) {
  await saved((current) => {
    if (!current || next(current).seed !== game.options.seed) throw Error('Season changed');
    return recordMatchday(current, finish(current, game, 'play'));
  });
}

/** Throw unless a saved board record is well formed. */
function validateBoard(b: NonNullable<Season['board']>, fixtureCount: number): void {
  const int = (n: unknown, lo: number, hi: number) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
  const ok =
    typeof b === 'object' &&
    b !== null &&
    int(b.confidence, 0, 100) &&
    int(b.reputation, 0, 100) &&
    int(b.warnings, 0, 5) &&
    typeof b.press === 'object' &&
    b.press !== null &&
    Object.entries(b.press).every(([k, v]) => int(Number(k), 0, fixtureCount - 1) && String(Number(k)) === k && int(v, 0, 2));
  if (!ok) throw Error('Invalid board');
}
