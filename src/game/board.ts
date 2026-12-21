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
 * The board: season goals, confidence, reputation and the sack, plus the press questions before
 * matches. Confidence is derived from the results log and the recorded press answers, so it can never
 * disagree with the season; only the starting values, reputation and press answers are stored.
 */

import { matchesPerClub, scheduleOf } from './fixtures';
import { standings, type Season } from './league';
import { ovrOf } from './market';

/** What the season record keeps about the board. */
export interface Board {
  /** Confidence at the start of the season, 0 to 100. */
  confidence: number;
  /** Standing of the manager, 0 to 100: raises the board's patience. */
  reputation: number;
  /** Answers given to the press by fixture index (the question before that fixture): 0 careful, 1 measured, 2 bold. */
  press: Record<string, number>;
  /** Times the board has warned the manager. A second bad season is the sack. */
  warnings: number;
}

/** The board's confidence below which the manager is in danger at the end of a season. */
export const SACK_BELOW = 25;
/** Confidence points for a win, draw and defeat. */
export const MATCH_POINTS = { win: 4, draw: 0, loss: -5 } as const;

/** Confidence a manager of this reputation starts a season with. */
export const patience = (reputation: number): number => Math.max(20, Math.min(80, Math.round(40 + reputation * 0.4)));

/** The board's record, with defaults for a manager who has none yet. */
export function boardOf(s: Season): Board {
  const b = s.board;
  return { confidence: b?.confidence ?? patience(50), reputation: b?.reputation ?? 50, press: b?.press ?? {}, warnings: b?.warnings ?? 0 };
}

const clamp = (n: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, Math.round(n)));
const strength = (s: Season, side: number): number => s.sides[side].starters.reduce((n, p) => n + ovrOf(p), 0) / Math.max(1, s.sides[side].starters.length);

/** How strong the managed club is among its league rivals, with 1 the strongest. */
export function strengthRank(s: Season): number {
  const mine = strength(s, 0);
  return 1 + s.sides.slice(1).filter((_, i) => strength(s, i + 1) > mine).length;
}

/** What the board expects this season. */
export interface Goals {
  /** Finish in this place or higher (1 is champions). */
  place: number;
  /** Win at least this many of the club's league matches. */
  wins: number;
}

/** Goals from the club's strength rank: the strongest must win the league, the weakest need only avoid last. */
export function goalsOf(s: Season): Goals {
  const rank = strengthRank(s);
  const clubs = s.sides.length;
  const share = (clubs - rank) / (clubs - 1);
  return { place: Math.min(clubs - 1, rank), wins: Math.max(1, Math.round(matchesPerClub(clubs) * (1 / 6 + share / 2))) };
}

/** One match of the managed club, in order, with the fixture index. */
function matches(s: Season): { index: number; result: 'W' | 'D' | 'L' }[] {
  const out: { index: number; result: 'W' | 'D' | 'L' }[] = [];
  const schedule = scheduleOf(s);
  for (const r of s.log) {
    const at = (schedule[r.index] as readonly number[]).indexOf(0);
    if (at < 0) continue;
    const f = r.score[at];
    const a = r.score[1 - at];
    out.push({ index: r.index, result: f > a ? 'W' : f === a ? 'D' : 'L' });
  }
  return out;
}

/** Points a press answer earns once the next match of the club is known. */
export function pressPoints(answer: number, result: 'W' | 'D' | 'L'): number {
  if (answer === 0) return 1;
  if (answer === 1) return result === 'W' ? 2 : result === 'D' ? 0 : -2;
  return result === 'W' ? 4 : result === 'D' ? -1 : -4;
}

/** The board's confidence right now, 0 to 100. */
export function confidenceNow(s: Season): number {
  const b = boardOf(s);
  let c = b.confidence;
  const ms = matches(s);
  const weight = 6 / matchesPerClub(s.sides.length);
  for (const m of ms) c += weight * MATCH_POINTS[m.result === 'W' ? 'win' : m.result === 'D' ? 'draw' : 'loss'];
  // A press answer counts against the first match of the club at or after its question.
  for (const [k, answer] of Object.entries(b.press)) {
    const m = ms.find((x) => x.index >= Number(k));
    if (m) c += weight * pressPoints(answer, m.result);
  }
  return clamp(c);
}

/** How the goals stand: current place, wins so far, and whether each is met or still possible. */
export function goalStatus(s: Season) {
  const g = goalsOf(s);
  const table = standings(s);
  const place = table.findIndex((t) => t.i === 0) + 1;
  const wins = matches(s).filter((m) => m.result === 'W').length;
  const played = matches(s).length;
  return {
    goals: g,
    place,
    wins,
    played,
    placeMet: place <= g.place,
    winsMet: wins >= g.wins,
    winsPossible: wins + (matchesPerClub(s.sides.length) - played) >= g.wins,
  };
}

/** The board's verdict at the end of a season. */
export type Verdict = 'delighted' | 'satisfied' | 'worried' | 'warning' | 'sacked';

/** Verdict and final confidence for a finished season; undefined before that. */
export function verdictOf(s: Season): { verdict: Verdict; confidence: number } | undefined {
  if (s.log.length < scheduleOf(s).length || s.unemployed) return undefined;
  const st = goalStatus(s);
  const confidence = clamp(confidenceNow(s) + (st.placeMet ? 8 : -8) + (st.winsMet ? 4 : -4));
  const b = boardOf(s);
  if (confidence < SACK_BELOW) return { verdict: b.warnings >= 1 ? 'sacked' : 'warning', confidence };
  return { verdict: confidence >= 75 ? 'delighted' : confidence >= 50 ? 'satisfied' : 'worried', confidence };
}

/** A press question with three answers, from careful to bold. */
export interface Question {
  /** Fixture index it is asked before. */
  index: number;
  text: string;
  answers: [string, string, string];
}

/** The question before the next fixture, or undefined when answered, season over or unemployed. */
export function pressQuestion(s: Season): Question | undefined {
  if (s.unemployed || s.log.length >= scheduleOf(s).length) return undefined;
  const index = s.log.length;
  if (boardOf(s).press[String(index)] !== undefined) return undefined;
  const last = matches(s).at(-1);
  if (!last)
    return {
      index,
      text: 'The season is about to start. What are your ambitions?',
      answers: ['We want to build steadily.', 'We will fight for a high place.', 'We are here to win the league.'],
    };
  if (last.result === 'L')
    return {
      index,
      text: 'Supporters are unhappy after the defeat. What do you say?',
      answers: ['We need to stay calm.', 'We will respond on the pitch.', 'That will not happen again.'],
    };
  if (last.result === 'W')
    return { index, text: 'A good win. Can you keep it going?', answers: ['One match at a time.', 'We are improving.', 'Nobody can stop this team.'] };
  return { index, text: 'A draw. Was it two points dropped?', answers: ['A point is a point.', 'We wanted more.', 'We should have won easily.'] };
}

/** Record an answer (0 careful, 1 measured, 2 bold) to the current question. */
export function answerPress(s: Season, answer: number): Season {
  const q = pressQuestion(s);
  if (!q) throw Error('There is no question to answer.');
  if (![0, 1, 2].includes(answer)) throw Error('Choose an answer.');
  const b = boardOf(s);
  return { ...s, board: { ...b, press: { ...b.press, [String(q.index)]: answer } } };
}

/**
 * Close the season for the board, called by the summer rollover: reputation moves with the finish,
 * the next season starts with confidence between where it ended and the manager's patience, a first
 * bad season is a warning and a second is the sack. Returns the new board and whether he is sacked.
 */
export function boardSummer(s: Season): { board: Board; sacked: boolean } {
  const b = boardOf(s);
  const v = verdictOf(s);
  if (!v) return { board: { ...b, press: {} }, sacked: false };
  const st = goalStatus(s);
  const finish = Math.round(8 - (12 * (st.place - 1)) / (s.sides.length - 1));
  const reputation = clamp(b.reputation + finish + (st.placeMet ? 2 : 0) + (st.winsMet ? 2 : 0) - (v.verdict === 'sacked' ? 5 : 0));
  const sacked = v.verdict === 'sacked';
  const warnings = sacked
    ? 0
    : v.verdict === 'warning'
      ? b.warnings + 1
      : v.verdict === 'worried'
        ? b.warnings
        : Math.max(0, b.warnings - (v.verdict === 'delighted' ? 1 : 0));
  const confidence = sacked ? patience(reputation) : clamp((v.confidence + patience(reputation)) / 2);
  return { board: { confidence, reputation, press: {}, warnings }, sacked };
}

/** A new club starts the manager with the board's patience for his reputation. */
export function freshBoard(s: Season): Board {
  const b = boardOf(s);
  return { confidence: patience(b.reputation), reputation: b.reputation, press: {}, warnings: 0 };
}
