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
 * Training: one team plan for the whole squad (balanced, attack, defence or fitness), a schedule
 * (light, normal or intense), two individual sessions each week for any player, and position
 * retraining that restores a player's rating in three steps (50%, 75%, then 90%).
 * Intensity affects match recovery and injuries; the plan and sessions change weekly development.
 * Position retraining remains a gradual adjustment each summer.
 */

import type { Season } from './league';
import { abilityOf, withCurrentAbility } from './playerAbility';
import { bestXI, marketOf, ovrOf, squadOf } from './market';
import { matchdayAt, scheduleOf } from './fixtures';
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

/** The one plan the whole squad follows every week. */
export type TeamPlan = 'balanced' | 'attack' | 'defence' | 'fitness';
export const TEAM_PLANS: readonly TeamPlan[] = ['balanced', 'attack', 'defence', 'fitness'];

/** Extra sessions given in one week: `week` is the matchday they were given for, `uids` may repeat a player. */
export interface Sessions {
  week: number;
  uids: string[];
}

/** The managed club's training plan. */
export interface Training {
  intensity: Intensity;
  plan: TeamPlan;
  /** Extra sessions given this week, cleared when the matchday has been played. */
  sessions?: Sessions;
  retrain: Record<string, Retrain>;
}

/** Individual sessions the manager can give each week. */
export const SESSIONS_PER_WEEK = 2;
/** Each session adds this much to a player's weekly development. */
export const SESSION_BOOST = 0.15;
/** Most players being retrained at once. */
export const MAX_RETRAIN = 2;
/** Share of the old rating kept while retraining: when he starts, after one summer, and when he finishes. */
export const RETRAIN_SHARE = [0.5, 0.75, 0.9] as const;

/** The plan, with defaults when none was set. */
export function trainingOf(s: Season): Training {
  const t = marketOf(s).training;
  return { intensity: t?.intensity ?? 'normal', plan: t?.plan ?? 'balanced', ...(t?.sessions ? { sessions: t.sessions } : {}), retrain: t?.retrain ?? {} };
}

/** The week (matchday number) the next fixture belongs to. */
export const trainingWeek = (s: Season): number => matchdayAt(s.log.length, s.sides.length);

/** Extra sessions given so far this week, by uid with repeats. */
export function sessionsGiven(s: Season): string[] {
  const t = trainingOf(s);
  return t.sessions && t.sessions.week === trainingWeek(s) ? t.sessions.uids : [];
}

/** Sessions still available this week. */
export const sessionsLeft = (s: Season): number => (s.log.length >= scheduleOf(s).length ? 0 : SESSIONS_PER_WEEK - sessionsGiven(s).length);

/** How a plan changes one player's weekly development. Fitness work eases the decline of older players. */
export function planFactor(plan: TeamPlan, role: Role, age: number): number {
  switch (plan) {
    case 'attack':
      return { GK: 0.96, DEF: 0.96, MID: 1.04, FWD: 1.1 }[role];
    case 'defence':
      return { GK: 1.08, DEF: 1.1, MID: 1.02, FWD: 0.96 }[role];
    case 'fitness':
      return age > 30 ? 1.25 : 0.97;
    default:
      return 1;
  }
}

/** Match load for the care record: -1 light, 0 normal, 1 intense. */
export const loadOf = (i: Intensity): -1 | 0 | 1 => (i === 'light' ? -1 : i === 'intense' ? 1 : 0);

const put = (s: Season, t: Training): Season => {
  const m = marketOf(s);
  const plain = t.intensity === 'normal' && t.plan === 'balanced' && !t.sessions?.uids.length && !Object.keys(t.retrain).length;
  const { training: _drop, ...rest } = m;
  void _drop;
  return { ...s, market: plain ? rest : { ...rest, training: t } };
};

/** Choose the team schedule. Free, and can change any time. */
export function setIntensity(s: Season, intensity: Intensity): Season {
  return put(s, { ...trainingOf(s), intensity });
}

/** Choose the plan the whole squad follows. Free, and can change at any time. */
export function setPlan(s: Season, plan: TeamPlan): Season {
  return put(s, { ...trainingOf(s), plan });
}

/** Give a player of the managed club one of this week's extra sessions. */
export function giveSession(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const p = squadOf(s.sides[0]).find((q) => q.uid === uid);
  if (!p) return { ok: false, reason: 'He is not in your squad.' };
  if (sessionsLeft(s) <= 0) return { ok: false, reason: 'No sessions left this week: you have ' + SESSIONS_PER_WEEK + ' a week.' };
  const t = trainingOf(s);
  const uids = [...sessionsGiven(s), uid];
  return { ok: true, season: put(s, { ...t, sessions: { week: trainingWeek(s), uids } }), message: p.name + ' trains extra this week.' };
}

/** Take back a session that has not been used yet. */
export function cancelSession(s: Season, uid: string): Season {
  const given = sessionsGiven(s);
  const at = given.lastIndexOf(uid);
  if (at < 0) return s;
  const uids = given.filter((_, i) => i !== at);
  const t = trainingOf(s);
  const { sessions: _drop, ...rest } = t;
  void _drop;
  return put(s, uids.length ? { ...rest, sessions: { week: trainingWeek(s), uids } } : rest);
}

/** Clear the week's sessions once the matchday has been played. */
export function clearSessions(s: Season): Season {
  const t = trainingOf(s);
  if (!t.sessions) return s;
  const { sessions: _drop, ...rest } = t;
  void _drop;
  return put(s, rest);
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
  const move = (q: typeof p) => (q.uid === uid ? { ...withCurrentAbility(q, now), role: to } : q);
  const moved = bestXI({ ...side, starters: side.starters.map(move), bench: side.bench.map(move) }, squadOf(side).map(move));
  const sides = [moved, ...s.sides.slice(1)];
  const next = put({ ...s, sides }, { ...t, retrain: { ...t.retrain, [uid]: { to, original, owed: original - now, stage: 0 } } });
  return { ok: true, season: next, message: p.name + ' starts learning ' + to + '. He plays it at ' + Math.round(RETRAIN_SHARE[0] * 100) + '% for now.' };
}

/**
 * Retraining recovers part of the former rating each summer. Weekly development has already
 * accounted for the team schedule and individual focus. Drop entries for players who have left.
 */
export function trainingSummer(s: Season): Season {
  const t = trainingOf(s);
  if (s.unemployed || !Object.keys(t.retrain).length) return s.unemployed ? put(s, { intensity: t.intensity, plan: t.plan, retrain: {} }) : clearSessions(s);
  const side = s.sides[0];
  const here = new Map(squadOf(side).map((p) => [p.uid, p]));
  const delta = new Map<string, number>();
  const retrain: Record<string, Retrain> = {};
  for (const [uid, r] of Object.entries(t.retrain)) {
    if (!here.has(uid)) continue;
    const share = RETRAIN_SHARE[r.stage + 1];
    const owed = Math.round(r.original * (1 - share));
    delta.set(uid, r.owed - owed);
    if (r.stage === 0) retrain[uid] = { ...r, owed, stage: 1 };
  }
  const grow = (p: (typeof side.starters)[number]) =>
    delta.has(p.uid) ? withCurrentAbility(p, Math.min(abilityOf(p).potential, ovrOf(p) + delta.get(p.uid)!)) : p;
  const sides = [{ ...side, starters: side.starters.map(grow), bench: side.bench.map(grow) }, ...s.sides.slice(1)];
  return put({ ...s, sides }, { intensity: t.intensity, plan: t.plan, retrain });
}
