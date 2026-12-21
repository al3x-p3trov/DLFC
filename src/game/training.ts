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
 * Training: a team schedule (light, normal or intense), individual focus for up to three players
 * and position retraining that restores a player's rating in three steps (50%, 75%, then 90%).
 * Effects: intensity changes recovery and injury chances in every match; focus and retraining
 * are applied each summer by {@link trainingSummer}.
 */

import type { Season } from './league';
import { bestXI, marketOf, ovrOf, squadOf, staffOf } from './market';
import type { BidResult } from './market';
import type { Role } from '../sim/config';

/** The team schedule. */
export type Intensity = 'light' | 'normal' | 'intense';

/** A player being taught a new position. `original` is his rating before and `owed` the points he is still missing. */
export interface Retrain {
  to: Role;
  original: number;
  owed: number;
  /** Summers completed: 0 plays at 50%, 1 at 75%; at 2 he finishes at 90% and the entry is removed. */
  stage: 0 | 1;
}

/** The managed club's training plan. */
export interface Training {
  intensity: Intensity;
  /** Players on an individual programme, by uid. */
  focus: string[];
  retrain: Record<string, Retrain>;
}

/** Most players on individual programmes. */
export const MAX_FOCUS = 3;
/** Most players being retrained at once. */
export const MAX_RETRAIN = 2;
/** Share of the old rating kept while retraining: when he starts, after one summer, and when he finishes. */
export const RETRAIN_SHARE = [0.5, 0.75, 0.9] as const;
/** Players above this rating no longer improve from individual focus. */
export const FOCUS_CEILING = 90;

/** The plan, with defaults when none was set. */
export function trainingOf(s: Season): Training {
  const t = marketOf(s).training;
  return { intensity: t?.intensity ?? 'normal', focus: t?.focus ?? [], retrain: t?.retrain ?? {} };
}

/** Match load for the care record: -1 light, 0 normal, 1 intense. */
export const loadOf = (i: Intensity): -1 | 0 | 1 => (i === 'light' ? -1 : i === 'intense' ? 1 : 0);

const put = (s: Season, t: Training): Season => {
  const m = marketOf(s);
  const plain = t.intensity === 'normal' && !t.focus.length && !Object.keys(t.retrain).length;
  const { training: _drop, ...rest } = m;
  void _drop;
  return { ...s, market: plain ? rest : { ...rest, training: t } };
};

/** Choose the team schedule. Free, and can change any time. */
export function setIntensity(s: Season, intensity: Intensity): Season {
  return put(s, { ...trainingOf(s), intensity });
}

/** Put a player of the managed club on an individual programme, or take him off it. */
export function toggleFocus(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const t = trainingOf(s);
  if (t.focus.includes(uid)) return { ok: true, season: put(s, { ...t, focus: t.focus.filter((u) => u !== uid) }), message: 'Programme ended.' };
  const p = squadOf(s.sides[0]).find((q) => q.uid === uid);
  if (!p) return { ok: false, reason: 'He is not in your squad.' };
  if (t.focus.length >= MAX_FOCUS) return { ok: false, reason: 'Only ' + MAX_FOCUS + ' players can have a programme.' };
  return { ok: true, season: put(s, { ...t, focus: [...t.focus, uid] }), message: p.name + ' starts an individual programme.' };
}

/** Roles a player of `role` can be retrained into (goalkeepers cannot move). */
export const retrainTargets = (role: Role): Role[] => (role === 'GK' ? [] : (['DEF', 'MID', 'FWD'] as Role[]).filter((r) => r !== role));

/** Start teaching a player a new position: he takes it up at once, at half his old rating. */
export function startRetrain(s: Season, uid: string, to: Role): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const t = trainingOf(s);
  const side = s.sides[0];
  const p = squadOf(side).find((q) => q.uid === uid);
  if (!p) return { ok: false, reason: 'He is not in your squad.' };
  if (!retrainTargets(p.role).includes(to))
    return { ok: false, reason: p.role === 'GK' ? 'Goalkeepers cannot change position.' : 'Choose a different position.' };
  if (t.retrain[uid]) return { ok: false, reason: p.name + ' is already being retrained.' };
  if (Object.keys(t.retrain).length >= MAX_RETRAIN) return { ok: false, reason: 'Only ' + MAX_RETRAIN + ' players can be retrained at once.' };
  const slots = side.starters.filter((q) => q.role === p.role).length;
  if (squadOf(side).filter((q) => q.role === p.role).length <= slots)
    return { ok: false, reason: 'You need cover at ' + p.role + ' first: nobody could replace him.' };
  const original = ovrOf(p);
  const now = Math.round(original * RETRAIN_SHARE[0]);
  const move = (q: typeof p) => (q.uid === uid ? { ...q, role: to, ovr: now } : q);
  const moved = bestXI({ ...side, starters: side.starters.map(move), bench: side.bench.map(move) }, squadOf(side).map(move));
  const sides = [moved, ...s.sides.slice(1)];
  const next = put({ ...s, sides }, { ...t, retrain: { ...t.retrain, [uid]: { to, original, owed: original - now, stage: 0 } } });
  return { ok: true, season: next, message: p.name + ' starts learning ' + to + '. He plays it at ' + Math.round(RETRAIN_SHARE[0] * 100) + '% for now.' };
}

/**
 * Apply the summer's training to the managed club: retraining steps up, focused players improve
 * (one point, plus one with a coach of level 4 or 5 and one more on an intense schedule), and
 * entries for players who have left are dropped.
 */
export function trainingSummer(s: Season): Season {
  const t = trainingOf(s);
  if (s.unemployed || (!t.focus.length && !Object.keys(t.retrain).length)) return s.unemployed ? put(s, { intensity: t.intensity, focus: [], retrain: {} }) : s;
  const side = s.sides[0];
  const here = new Map(squadOf(side).map((p) => [p.uid, p]));
  const gain = 1 + (staffOf(s, side.id).coach >= 4 ? 1 : 0) + (t.intensity === 'intense' ? 1 : 0);
  const delta = new Map<string, number>();
  const retrain: Record<string, Retrain> = {};
  for (const [uid, r] of Object.entries(t.retrain)) {
    if (!here.has(uid)) continue;
    const share = RETRAIN_SHARE[r.stage + 1];
    const owed = Math.round(r.original * (1 - share));
    delta.set(uid, r.owed - owed);
    if (r.stage === 0) retrain[uid] = { ...r, owed, stage: 1 };
  }
  const focus = t.focus.filter((u) => here.has(u));
  for (const uid of focus) if (ovrOf(here.get(uid)!) < FOCUS_CEILING) delta.set(uid, (delta.get(uid) ?? 0) + gain);
  const grow = (p: (typeof side.starters)[number]) => (delta.has(p.uid) ? { ...p, ovr: Math.max(1, Math.min(99, ovrOf(p) + delta.get(p.uid)!)) } : p);
  const sides = [{ ...side, starters: side.starters.map(grow), bench: side.bench.map(grow) }, ...s.sides.slice(1)];
  return put({ ...s, sides }, { intensity: t.intensity, focus, retrain });
}
