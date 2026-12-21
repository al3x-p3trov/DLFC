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
 * Life around the club: the dressing room (age groups, leaders, who is happy), the fans' mood, the
 * trophy room (one line per finished season) and challenge goals. Everything is derived from the
 * season's results and squad, so only instructions, the team talk and honours are stored.
 */

import { scheduleOf } from './fixtures';
import type { Season } from './league';
import { ovrOf, squadOf } from './market';
import { INSTRUCTIONS, TALKS, type Instruction, type Talk } from './orders';
import { rankOfPlayer } from './lineups';
import type { Starter } from '../sim/clubs';

/** One finished season of the managed club. */
export interface Honour {
  year: number;
  club: string;
  /** Zero-based finishing position. */
  finish: number;
  /** Clubs in the division. */
  clubs: number;
  /** Division tier, 1 is the top. */
  tier: number;
}

type Result = { ok: true; season: Season } | { ok: false; reason: string };

/** Give a starter an instruction. */
export function setInstruction(s: Season, uid: string, instruction: Instruction): Result {
  if (!INSTRUCTIONS.includes(instruction)) return { ok: false, reason: 'Unknown instruction.' };
  if (!squadOf(s.sides[0]).some((p) => p.uid === uid)) return { ok: false, reason: 'He is not in your squad.' };
  const { [uid]: _old, ...rest } = s.instructions ?? {};
  void _old;
  const instructions = instruction === 'balanced' ? rest : { ...rest, [uid]: instruction };
  return { ok: true, season: { ...s, instructions: Object.keys(instructions).length ? instructions : undefined } };
}

/** Choose the talk before the next match; `undefined` says nothing. */
export function setTalk(s: Season, talk: Talk | undefined): Result {
  if (talk !== undefined && !TALKS.includes(talk)) return { ok: false, reason: 'Unknown talk.' };
  return { ok: true, season: { ...s, talk } };
}

/** Results of the managed club so far, as goal difference per match, oldest first. */
function results(s: Season): number[] {
  const schedule = scheduleOf(s);
  return s.log.flatMap((r) => {
    const at = schedule[r.index].indexOf(0);
    return at < 0 ? [] : [r.score[at] - r.score[1 - at]];
  });
}

/** The fans' mood, 0 to 100: the last five results count most, a long unbeaten run lifts it. */
export function fanMood(s: Season): number {
  const r = results(s);
  if (!r.length) return 60;
  const last = r.slice(-5);
  const form = last.reduce((a, d) => a + (d > 0 ? 3 : d === 0 ? 1 : -2), 0);
  const unbeaten = (() => {
    let n = 0;
    for (let i = r.length - 1; i >= 0 && r[i] >= 0; i--) n++;
    return n;
  })();
  return Math.max(0, Math.min(100, Math.round(55 + form * 4 + Math.min(10, unbeaten))));
}

/** A word for a mood number. */
export const moodWord = (n: number): string => (n >= 80 ? 'Delighted' : n >= 60 ? 'Happy' : n >= 40 ? 'Restless' : n >= 20 ? 'Unhappy' : 'Furious');

/** Minutes a player has played in the last five matches of the managed club, as a share of what he could have. */
function playingShare(s: Season, uid: string): number {
  const schedule = scheduleOf(s);
  const mine = s.log.filter((r) => schedule[r.index].includes(0)).slice(-5);
  if (!mine.length) return 1;
  const played = mine.reduce((a, r) => a + (r.reports?.find((e) => e.uid === uid)?.minutes ?? 0), 0);
  return played / (mine.length * 90);
}

/** How happy a player is, 0 to 100: playing time against his rank, plus the team's results. */
export function happinessOf(s: Season, p: Starter): number {
  const rank = rankOfPlayer(s, p.uid);
  const want = rank === 'key' ? 0.8 : rank === 'first' ? 0.6 : rank === 'rotation' ? 0.3 : 0;
  const gap = playingShare(s, p.uid) - want;
  const base = 60 + Math.max(-40, Math.min(25, gap * 60)) + (fanMood(s) - 50) * 0.2;
  return Math.max(0, Math.min(100, Math.round(base)));
}

/** The age groups of the dressing room. */
export function groupsOf(s: Season): { name: string; players: Starter[] }[] {
  const squad = squadOf(s.sides[0]);
  const age = (p: Starter): number => p.age ?? 25;
  return [
    { name: 'Youngsters (under 22)', players: squad.filter((p) => age(p) < 22) },
    { name: 'Prime (22 to 28)', players: squad.filter((p) => age(p) >= 22 && age(p) <= 28) },
    { name: 'Veterans (29 and over)', players: squad.filter((p) => age(p) >= 29) },
  ];
}

/** The dressing room's leaders: the captain first, then the best of the older players. */
export function leadersOf(s: Season): Starter[] {
  const squad = squadOf(s.sides[0]);
  const captain = squad.find((p) => p.uid === s.captain);
  const rest = squad
    .filter((p) => p.uid !== captain?.uid)
    .sort((a, b) => ((b.age ?? 25) >= 27 ? ovrOf(b) + 8 : ovrOf(b)) - ((a.age ?? 25) >= 27 ? ovrOf(a) + 8 : ovrOf(a)) || a.uid.localeCompare(b.uid));
  return [...(captain ? [captain] : []), ...rest].slice(0, 3);
}

/** A challenge with its progress; `done` is true once met. */
export interface Challenge {
  name: string;
  detail: string;
  done: boolean;
}

/** Goals for the season, judged from the results so far and the honours. */
export function challengesOf(s: Season): Challenge[] {
  const r = results(s);
  let run = 0,
    best = 0;
  for (const d of r) {
    run = d > 0 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const honours = s.honours ?? [];
  return [
    { name: 'Winning streak', detail: 'Win five matches in a row this season (best run ' + best + ').', done: best >= 5 },
    { name: 'Clean sweep at home', detail: 'Score at least three goals in a match.', done: s.log.some((x) => x.score.some((g) => g >= 3)) },
    { name: 'Unbeaten start', detail: 'Do not lose any of the first six matches.', done: r.length >= 6 && r.slice(0, 6).every((d) => d >= 0) },
    { name: 'Champions', detail: 'Win a league title.', done: honours.some((h) => h.finish === 0) },
    { name: 'Climb the ladder', detail: 'Win promotion from the second tier or lower.', done: honours.some((h) => h.tier > 1 && h.finish < 3) },
    { name: 'Five seasons', detail: 'Manage for five seasons (' + honours.length + ' done).', done: honours.length >= 5 },
  ];
}

/** Throw unless saved instructions, talk and honours are well formed. */
export function validateClubLife(v: { instructions?: unknown; talk?: unknown; honours?: unknown }): void {
  if (v.instructions !== undefined) {
    if (!v.instructions || typeof v.instructions !== 'object' || Array.isArray(v.instructions)) throw Error('Invalid instructions');
    for (const [uid, i] of Object.entries(v.instructions))
      if (!uid || uid.length > 64 || !INSTRUCTIONS.includes(i as Instruction)) throw Error('Invalid instructions');
  }
  if (v.talk !== undefined && !TALKS.includes(v.talk as Talk)) throw Error('Invalid talk');
  if (v.honours !== undefined) {
    if (!Array.isArray(v.honours) || v.honours.length > 60) throw Error('Invalid honours');
    for (const h of v.honours as Honour[])
      if (
        !h ||
        !Number.isInteger(h.year) ||
        typeof h.club !== 'string' ||
        h.club.length < 1 ||
        h.club.length > 80 ||
        !Number.isInteger(h.finish) ||
        h.finish < 0 ||
        !Number.isInteger(h.clubs) ||
        h.clubs < 2 ||
        !Number.isInteger(h.tier) ||
        h.tier < 1
      )
        throw Error('Invalid honours');
  }
}
