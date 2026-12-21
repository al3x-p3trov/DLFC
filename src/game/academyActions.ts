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
 * The manager's academy decisions: promote a player to the next age-group team, or into the first
 * team. The rules (a minimum age of 14 for the U19s, the U21s and the first team) live in `youth.ts`;
 * this file applies them to a season.
 */

import type { Season } from './league';
import { youthOf } from './league';
import { MAX_SQUAD_SIZE, staffOf, squadOf, type BidResult } from './market';
import { academyTeams, ageLabel, intakeSize, MAX_MENTORS, MAX_YOUTH_LOANS, MIN_LOAN_AGE, promoteFirstTeam, promoteYouth, youthOvr } from './youth';
import { limitSquad, bestXI } from './market';

/** How many age-group teams the managed club runs right now. */
export function teamsOf(s: Season): number {
  return academyTeams(s.sides[0], s.sides, staffOf(s, s.sides[0].id).academy);
}

/** Move a player to the next team up, if his age allows it. */
export function promoteTeam(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const r = promoteYouth(youthOf(s), uid);
  return r.ok ? { ok: true, season: { ...s, youth: r.youth }, message: r.message } : r;
}

/** Take a player into the first team. He needs to be 14 or older and the squad needs a free place. */
export function promoteFirst(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const side = s.sides[0];
  if (squadOf(side).length >= MAX_SQUAD_SIZE) return { ok: false, reason: 'Your squad is full (' + MAX_SQUAD_SIZE + '). Release or sell a player first.' };
  const r = promoteFirstTeam(youthOf(s), uid, staffOf(s, side.id).training);
  if (!r.ok) return r;
  const player = { ...r.player, leagueTier: side.leagueTier ?? 1 };
  const limited = limitSquad(bestXI(side, [...squadOf(side), player]));
  if (limited.released.some((p) => p.uid === uid)) return { ok: false, reason: 'The squad has no room for him.' };
  return { ok: true, season: { ...s, youth: r.youth, sides: s.sides.map((x, i) => (i === 0 ? limited.side : x)) }, message: r.message };
}

/** Send a youngster out on loan for the season: he comes back with more potential. */
export function loanYouth(s: Season, uid: string): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const ladder = youthOf(s);
  const y = ladder.find((x) => x.uid === uid);
  if (!y) return { ok: false, reason: 'He is not in your academy.' };
  if (y.loan) return { ok: false, reason: y.name + ' is already out on loan.' };
  if (y.age < MIN_LOAN_AGE) return { ok: false, reason: y.name + ' is too young. A youth loan needs a player of ' + MIN_LOAN_AGE + ' or older.' };
  if (ladder.filter((x) => x.loan).length >= MAX_YOUTH_LOANS) return { ok: false, reason: 'You can have ' + MAX_YOUTH_LOANS + ' youngsters out on loan.' };
  return {
    ok: true,
    season: { ...s, youth: ladder.map((x) => (x === y ? { ...x, loan: true } : x)) },
    message: y.name + ' goes out on loan until the summer.',
  };
}

/** Pair a youngster with a first-team mentor of 27 or older; choosing nobody ends the pairing. */
export function setMentor(s: Season, uid: string, mentorUid: string | undefined): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const ladder = youthOf(s);
  const y = ladder.find((x) => x.uid === uid);
  if (!y) return { ok: false, reason: 'He is not in your academy.' };
  if (mentorUid === undefined) {
    const { mentor: _m, ...rest } = y;
    void _m;
    return { ok: true, season: { ...s, youth: ladder.map((x) => (x === y ? rest : x)) }, message: y.name + ' no longer has a mentor.' };
  }
  const mentor = squadOf(s.sides[0]).find((p) => p.uid === mentorUid);
  if (!mentor) return { ok: false, reason: 'He is not in your squad.' };
  if ((mentor.age ?? 25) < 27) return { ok: false, reason: mentor.name + ' is too young to mentor anyone. A mentor must be 27 or older.' };
  if (ladder.some((x) => x !== y && x.mentor === mentorUid)) return { ok: false, reason: mentor.name + ' already has a youngster to look after.' };
  if (y.mentor !== mentorUid && ladder.filter((x) => x.mentor).length >= MAX_MENTORS)
    return { ok: false, reason: 'You can run ' + MAX_MENTORS + ' mentoring pairs.' };
  return {
    ok: true,
    season: { ...s, youth: ladder.map((x) => (x === y ? { ...x, mentor: mentorUid } : x)) },
    message: mentor.name + ' will mentor ' + y.name + '.',
  };
}

/** What the next summer's intake looks like, as far as the scouts can tell. */
export function intakeReport(s: Season): { size: number; teams: number; error: number } {
  const staff = staffOf(s, s.sides[0].id);
  return { size: intakeSize(staff.academy), teams: teamsOf(s), error: Math.max(0, 5 - staff.scout) };
}

/** A youth-league table for one age group: the club against seven generated rivals, from the seed and the group's strength. */
export function youthLeague(s: Season, band: number): { name: string; pts: number; mine: boolean }[] {
  const staff = staffOf(s, s.sides[0].id);
  const kids = youthOf(s).filter((y) => y.band === band);
  const strength = kids.length ? kids.reduce((a, y) => a + youthOvr(y, staff.training), 0) / kids.length : 0;
  const played = Math.min(14, Math.floor(s.log.length / 2));
  const rivals = ['Rovers', 'United', 'Athletic', 'Wanderers', 'City', 'Town', 'Albion'];
  const rows = rivals.map((r, i) => {
    const base = 18 + ((s.seed >>> 0) % 7) + i * 2 + band;
    let pts = 0;
    for (let m = 0; m < played; m++) pts += ((s.seed + i * 31 + m * 17 + band * 7) >>> 0) % 3 === 0 ? 3 : ((s.seed + i * 13 + m) >>> 0) % 4 === 0 ? 1 : 0;
    return { name: r + ' ' + ageLabel(band), pts: Math.round(pts * (base / 22)), mine: false };
  });
  let mine = 0;
  for (let m = 0; m < played; m++) {
    const luck = ((s.seed + m * 29 + band * 11) >>> 0) % 100;
    mine += luck < strength + 10 ? 3 : luck < strength + 30 ? 1 : 0;
  }
  rows.push({ name: s.sides[0].name + ' ' + ageLabel(band), pts: mine, mine: true });
  return rows.sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
}
