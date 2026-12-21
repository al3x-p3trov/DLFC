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
 * Scouting: how precisely a manager sees players at other clubs.
 *
 * Idea: your own players are known exactly, but a rival's rating is only an estimate. The
 * estimate is off by a repeatable amount that shrinks as the scouting network improves, from
 * six points at level 1 to exact at level 5. The error is fixed for a player and a season, so
 * reopening the screen never lets you "re-roll" for a luckier number. Read next:
 * {@link scoutedRating}.
 */

import { hash } from './condition';
import type { Season } from './league';
import { balance, marketOf, ovrOf, squadOf, staffOf, askingPrice, type BidResult, type Deal } from './market';
import type { Starter } from '../sim/clubs';

/** Largest possible error, in rating points, at each scouting level 0 to 5. */
export const SCOUT_ERROR = [8, 6, 4, 2, 1, 0] as const;

/** What the scouts report: a best guess and the range the true rating lies in. */
export interface ScoutReport {
  estimate: number;
  low: number;
  high: number;
  exact: boolean;
}

/**
 * The managed club's view of a player. Own players are exact. For others the estimate is the true
 * rating plus a repeatable error within the range for the club's scouting level.
 */
export function scoutedRating(s: Season, p: Starter): ScoutReport {
  const truth = ovrOf(p);
  const own = s.sides[0].starters.concat(s.sides[0].bench).some((q) => q.uid === p.uid);
  const range = own || reportDone(s, p.uid) ? 0 : SCOUT_ERROR[Math.max(0, Math.min(5, staffOf(s, s.sides[0].id).scout))];
  const error = range === 0 ? 0 : (hash(s.seed, s.year, p.uid, 'scout') % (2 * range + 1)) - range;
  const estimate = Math.max(1, Math.min(99, truth + error));
  return { estimate, low: Math.max(1, estimate - range), high: Math.min(99, estimate + range), exact: range === 0 };
}

/** Money in k a scouting assignment costs. */
export const ASSIGNMENT_COST = 100;
/** The most players on the shortlist. */
export const MAX_SHORTLIST = 20;

/** Fixtures a scout needs to watch one player: three at the lowest levels, one at the top. */
export const assignmentLength = (level: number, mode: ScoutMode = 'normal'): number =>
  mode === 'fast' ? 1 : Math.max(1, 4 - Math.floor((Math.max(0, Math.min(5, level)) + 1) / 2));

/** How scouting works: `normal` as the level dictates, `fast` (one fixture per watch) or `complete` (every player already scouted, no assignments needed). */
export type ScoutMode = 'normal' | 'fast' | 'complete';

/** The chosen scouting mode (normal when never changed). */
export const scoutMode = (s: Season): ScoutMode => s.market?.scoutMode ?? 'normal';

/** Change the scouting mode. It can be changed at any time and does not cost anything. */
export function setScoutMode(s: Season, mode: ScoutMode): Season {
  const m = marketOf(s);
  const { scoutMode: _old, ...rest } = m;
  void _old;
  return { ...s, market: mode === 'normal' ? rest : { ...rest, scoutMode: mode } };
}

const lengthOf = (s: Season): number => assignmentLength(staffOf(s, s.sides[0].id).scout, scoutMode(s));

const assignments = (s: Season): Deal[] => marketOf(s).deals.filter((d) => d.kind === 'scout');

/** The assignment in progress: who is being watched and how many fixtures are left, or undefined. */
export function activeAssignment(s: Season): { uid: string; left: number } | undefined {
  if (scoutMode(s) === 'complete') return undefined;
  const len = lengthOf(s);
  for (const d of assignments(s)) {
    const left = d.round + len - s.log.length;
    if (left > 0) return { uid: d.uid, left };
  }
  return undefined;
}

/** True once a scout has finished watching this player this season: his rating is then exact. */
export function reportDone(s: Season, uid: string): boolean {
  if (scoutMode(s) === 'complete') return true;
  const len = lengthOf(s);
  return assignments(s).some((d) => d.uid === uid && d.round + len <= s.log.length);
}

/** Add a player to the shortlist, or take him off it. */
export function toggleShortlist(s: Season, uid: string): Season {
  const m = marketOf(s);
  const list = m.shortlist ?? [];
  if (list.includes(uid)) return { ...s, market: { ...m, shortlist: list.filter((u) => u !== uid) } };
  if (list.length >= MAX_SHORTLIST) throw Error('The shortlist is full (' + MAX_SHORTLIST + ').');
  return { ...s, market: { ...m, shortlist: [...list, uid] } };
}

/** Send the scout to watch one player of another club. One assignment at a time. */
export function assign(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  if (scoutMode(s) === 'complete') return { ok: false, reason: 'Every player is already fully scouted.' };
  const id = s.sides[0].id;
  const target = s.sides
    .slice(1)
    .flatMap((x) => squadOf(x))
    .find((p) => p.uid === uid);
  if (!target) return { ok: false, reason: 'You can only scout players at other clubs.' };
  if (reportDone(s, uid) || assignments(s).some((d) => d.uid === uid)) return { ok: false, reason: 'Already scouted this season.' };
  const active = activeAssignment(s);
  if (active) return { ok: false, reason: 'The scout is busy for ' + active.left + ' more fixture' + (active.left === 1 ? '' : 's') + '.' };
  if (balance(s, id) < ASSIGNMENT_COST) return { ok: false, reason: 'Not enough money. It costs ' + ASSIGNMENT_COST + 'k.' };
  const m = marketOf(s);
  const deal: Deal = { kind: 'scout', uid, from: id, to: id, fee: ASSIGNMENT_COST, round: s.log.length };
  return { ok: true, season: { ...s, market: { ...m, deals: [...m.deals, deal] } }, message: 'The scout will watch ' + target.name + '.' };
}

/** A written report on a player at another club. */
export interface FullReport {
  grade: 'A' | 'B' | 'C' | 'D' | 'E';
  /** Rating points above your weakest starter in his role (negative: below). */
  upgrade: number;
  /** Asking price in k. */
  price: number;
  /** Rating points per 100k of asking price, a rough guide to value. */
  value: 'good' | 'fair' | 'poor';
  verdict: string;
  /** How sure the scout is: 0 to 1. */
  confidence: number;
  exact: boolean;
}

/** What the scouts say about a player: grade, fit with your squad, price and how much to trust it. */
export function fullReport(s: Season, p: Starter): FullReport {
  const r = scoutedRating(s, p);
  const mine = s.sides[0].starters.filter((q) => q.role === p.role);
  const weakest = mine.length ? Math.min(...mine.map(ovrOf)) : 0;
  const upgrade = r.estimate - weakest;
  const price = askingPrice(s, p);
  const ratio = (r.estimate * 100) / Math.max(1, price + 200);
  const grade = r.estimate >= 80 ? 'A' : r.estimate >= 70 ? 'B' : r.estimate >= 60 ? 'C' : r.estimate >= 50 ? 'D' : 'E';
  const verdict =
    upgrade >= 5
      ? 'Would walk into your team'
      : upgrade >= 1
        ? 'Would improve your starting eleven'
        : upgrade >= -3
          ? 'Competes for a place'
          : 'Squad depth only';
  const confidence = r.exact ? 1 : Math.max(0.2, 1 - (r.high - r.low) / 20);
  return { grade, upgrade, price, value: ratio > 1.4 ? 'good' : ratio > 0.9 ? 'fair' : 'poor', verdict, confidence, exact: r.exact };
}
