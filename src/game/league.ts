/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { Match } from '../sim/match';
import { FORMATIONS, SIM_DT, type MatchFormat } from '../sim/config';
import type { ClubSide, Fixture, Starter } from '../sim/clubs';
import { schedule } from './fixtures';
import { develop, intake, INTAKE_SIZE } from './academy';
import { ageContracts, aiSignFree } from './contracts';
import { regionBonus } from './regions';
import { advanceYouth, initialYouth, type Youth } from './youth';
import { bestXI, fixtureNet, createMarket, rolloverMarket, squadOf, staffOf, type Market } from './market';
import { boardSummer, type Board } from './board';
import { loadOf, trainingOf, trainingSummer } from './training';
import { availableSide, applyReport, reportsFor, FULL_MATCH_MINUTES, type ConditionBook, type Mentality, type PlayerReport } from './condition';

export { schedule } from './fixtures';
export type Result = {
  index: number;
  seed: number;
  score: [number, number];
  goals: { minute: number; team: number; name: string; ownGoal: boolean }[];
  mode: 'play' | 'sim' | 'holiday';
  /** Minutes and cards of every player of both clubs. Absent in saves from before tactics and fitness existed. */
  reports?: PlayerReport[];
  /** Money in k each club gained or lost from this fixture, in schedule order (home, away); see `fixtureNet`. */
  money?: [number, number];
};
/**
 * A saved season. `start` is the squad condition on the first day and `mentality` the managed club's
 * approach; the condition at any later point is derived from `log` by {@link conditionAt}, so it can
 * never disagree with the recorded results.
 */
export type Season = {
  version: 1;
  year: number;
  seed: number;
  format: MatchFormat;
  sides: ClubSide[];
  log: Result[];
  start?: ConditionBook;
  mentality?: Mentality;
  /** Budgets, staff and deals; derived totals live in `market.ts`. Absent in older saves. */
  market?: Market;
  /** Finishing position of the managed club last season, 0 (champions) to 3; absent before the first season ends. */
  lastFinish?: number;
  /** The managed club's youth ladder, U9 to U21; absent until the first summer (see {@link youthOf}). */
  youth?: Youth[];
  /** True after resigning, until another club's job is accepted. */
  unemployed?: boolean;
  /** The board's record: confidence, reputation, press answers and warnings (see `board.ts`). */
  board?: Board;
};
/** Squad condition after the results recorded so far. */
export function conditionAt(s: Season): ConditionBook {
  return s.log.reduce((book, r) => applyReport(book, r.reports ?? [], r.seed), s.start ?? {});
}
export function createSeason(sides: ClubSide[], format: MatchFormat, seed: number): Season {
  if (sides.length !== 4 || new Set(sides.map((s) => s.id)).size !== 4) throw Error('Four different clubs required');
  return { version: 1, year: 1, seed, format, sides, log: [], market: createMarket(sides) };
}
export function standings(s: Season) {
  const table = s.sides.map((side, i) => ({ i, name: side.name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }));
  for (const r of s.log) {
    const teams = schedule[r.index];
    for (const t of [0, 1] as const) {
      const row = table[teams[t]],
        gf = r.score[t],
        ga = r.score[1 - t];
      row.p++;
      row.gf += gf;
      row.ga += ga;
      if (gf > ga) {
        row.w++;
        row.pts += 3;
      } else if (gf === ga) {
        row.d++;
        row.pts++;
      } else row.l++;
    }
  }
  return table.sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.i - b.i);
}
export function next(s: Season) {
  const i = s.log.length;
  if (i >= schedule.length) throw Error('Season complete');
  const [h, a] = schedule[i];
  const reverse = a === 0;
  const book = conditionAt(s);
  // Only the managed club (side 0) follows the chosen mentality; others play balanced.
  const ready = (k: number) => availableSide(s.sides[k], book, k === 0 ? (s.mentality ?? 'balanced') : 'balanced');
  const teams: Fixture = reverse ? [ready(a), ready(h)] : [ready(h), ready(a)];
  return { teams, reverse, index: i, seed: s.seed + i, managed: h === 0 || a === 0 };
}
export function record(s: Season, result: Result): Season {
  const f = next(s);
  if (f.index !== result.index || result.seed !== f.seed || result.score.length !== 2 || !result.score.every((v) => Number.isSafeInteger(v) && v >= 0))
    throw Error('Stale or invalid result');
  return { ...s, log: [...s.log, result] };
}
export function finish(s: Season, m: Match, mode: Result['mode']): Result {
  const { index, seed, reverse } = next(s);
  if (m.phase !== 'fullTime' || m.options.seed !== seed) throw Error('Unfinished fixture');
  const club = (t: 0 | 1) => {
    const side = m.options.clubFixture![t];
    const goals = m.score[t],
      against = m.score[1 - t];
    return fixtureNet(side, staffOf(s, side.id), goals, against);
  };
  const nets: [number, number] = reverse ? [club(1), club(0)] : [club(0), club(1)];
  const reports = [0, 1].flatMap((t) => matchReports(m, t as 0 | 1, s));
  return {
    index,
    seed,
    mode,
    reports,
    money: nets,
    score: reverse ? [m.score[1], m.score[0]] : [...m.score],
    goals: m.goalLog.map((g) => ({ minute: g.minute, name: g.scorerName ?? 'Unknown', ownGoal: g.ownGoal, team: reverse ? 1 - g.team : g.team })),
  };
}
/** Minutes and cards for one club of a finished match; substitutions split the minutes between the pair. */
function matchReports(m: Match, team: 0 | 1, s: Season): PlayerReport[] {
  const side = m.options.clubFixture![team];
  const played = new Map<string, PlayerReport>();
  for (const p of side.starters) played.set(p.uid, { uid: p.uid, minutes: FULL_MATCH_MINUTES, yellow: 0, red: false });
  if (team === 0) {
    for (const sub of m.substitutions) {
      const out = played.get(sub.out);
      const at = Math.max(0, Math.min(FULL_MATCH_MINUTES, sub.minute));
      if (out) out.minutes = at;
      played.set(sub.incoming, { uid: sub.incoming, minutes: FULL_MATCH_MINUTES - at, yellow: 0, red: false });
    }
  }
  for (const [uid, card] of m.cardsByUid) {
    const r = played.get(uid);
    if (r) {
      r.yellow = card.yellow;
      r.red = card.red;
    }
  }
  // Staff at the time of the match shape recovery and injuries; recorded so replays agree.
  const staff = staffOf(s, side.id);
  const load = side.id === s.sides[0].id ? loadOf(trainingOf(s).intensity) : 0;
  return reportsFor(side, played).map((r) => ({ ...r, care: { physio: staff.physio, coach: staff.coach, ...(load ? { load } : {}) } }));
}
export function simulate(s: Season, mode: 'sim' | 'holiday') {
  const f = next(s);
  const m = new Match({
    mode: 'match',
    clubFixture: f.teams,
    format: s.format,
    duration: 60,
    aiOnly: true,
    seed: f.seed,
    difficulty: 'medium',
    replays: false,
    teamNames: [f.teams[0].name, f.teams[1].name],
  });
  for (let i = 0; i < 240 / SIM_DT && m.phase !== 'fullTime'; i++) m.step(SIM_DT, null);
  return finish(s, m, mode);
}
export function rollover(old: Season): Season {
  if (old.log.length !== 12) throw Error('Finish this season first');
  // Training first: focused players improve and retrained players step up before the summer's other changes.
  const s = trainingSummer(old);
  // The summer break heals knocks and fitness and clears card counts; suspensions still carry over.
  const start: ConditionBook = {};
  for (const [uid, c] of Object.entries(conditionAt(s))) if (c.banned > 0) start[uid] = { fitness: 100, injured: 0, banned: c.banned, yellows: 0 };
  const verdict = boardSummer(old);
  const { sides: home, market } = rolloverMarket(s);
  // Summer: young players grow, then each academy delivers its prospects.
  // Players the managed club lets go become free agents until next summer.
  let pool: Starter[] = [];
  let youth = s.youth;
  const sides = home.map((side, i) => {
    // Contracts run down first: the managed club can lose players, the computer clubs renew.
    const aged = ageContracts(side, i === 0 && !s.unemployed);
    if (i === 0) pool = aged.left;
    let x = aged.side;
    let prospects = INTAKE_SIZE;
    if (i === 0 && !s.unemployed) {
      // The managed club's players come up through the youth ladder instead of a direct intake.
      const staff = market.staff[x.id];
      const step = advanceYouth(youthOf(s), s.seed, x.id, s.year + 1, staff.academy, staff.training, regionBonus(x.id));
      youth = step.youth;
      x = { ...x, bench: [...x.bench, ...step.graduates] };
      prospects = 0;
    }
    // The formation's roles come from the club's lineup before the summer, which a loan return may have shortened.
    const roles = s.sides.find((o) => o.id === x.id)!.starters.map((p) => p.role);
    return intake(develop(x, roles, market.staff[x.id].assistant), s.seed, s.year + 1, market.staff[x.id].academy, roles, prospects);
  });
  // Computer clubs pick up last summer's unsigned free agents; whoever is left is gone for good.
  const signed = aiSignFree(sides, s.market?.pool ?? [], market.budgets, 0);
  const lastFinish = standings(s).findIndex((row) => row.i === 0);
  return {
    ...s,
    sides: signed.sides,
    youth,
    market: { ...market, budgets: signed.budgets, pool },
    lastFinish,
    board: verdict.board,
    ...(verdict.sacked ? { unemployed: true, mentality: 'balanced' as const } : {}),
    year: s.year + 1,
    seed: s.seed + 12,
    log: [],
    start,
  };
}

/** Formations the managed club can pick, by index into `FORMATIONS[season.format]`, with their names. */
export const formationChoices = (s: Season): { index: number; name: string }[] => FORMATIONS[s.format].map((f, index) => ({ index, name: f.name }));

/**
 * Change the managed club's formation. The eleven is rebuilt as the best players for the new shape,
 * so the squad must hold enough players in each role; otherwise the change is refused with a reason.
 */
export function setFormation(s: Season, index: number): { ok: true; season: Season } | { ok: false; reason: string } {
  const formation = FORMATIONS[s.format][index];
  if (!formation) return { ok: false, reason: 'Unknown formation.' };
  const side = s.sides[0];
  const roles = formation.slots.map((slot) => slot.role);
  const squad = squadOf(side);
  for (const role of ['GK', 'DEF', 'MID', 'FWD'] as const) {
    const need = roles.filter((r) => r === role).length;
    if (squad.filter((p) => p.role === role).length < need) return { ok: false, reason: 'You need ' + need + ' ' + role + ' for ' + formation.name + '.' };
  }
  return { ok: true, season: { ...s, sides: s.sides.map((x, i) => (i === 0 ? { ...bestXI(x, squad, roles), formation: index } : x)) } };
}

/** The set pieces a manager can name a taker for. */
export const TAKER_KINDS = ['penalty', 'freeKick', 'corner'] as const;
export type TakerKind = (typeof TAKER_KINDS)[number];

/**
 * Name the managed club's taker of a set piece, or clear the choice with `undefined`. The player
 * must be an outfield player of the club. If he is injured, banned or off the pitch the match
 * falls back to the usual taker.
 */
export function setTaker(s: Season, kind: TakerKind, uid: string | undefined): { ok: true; season: Season } | { ok: false; reason: string } {
  const side = s.sides[0];
  if (uid !== undefined) {
    const player = squadOf(side).find((p) => p.uid === uid);
    if (!player) return { ok: false, reason: 'Unknown player.' };
    if (player.role === 'GK') return { ok: false, reason: 'A goalkeeper cannot take it.' };
  }
  const takers = { ...side.takers };
  if (uid === undefined) delete takers[kind];
  else takers[kind] = uid;
  return { ok: true, season: { ...s, sides: s.sides.map((x, i) => (i === 0 ? { ...x, takers } : x)) } };
}

/** The managed club's youth ladder: the saved one, or the starting ladder before the first summer. */
export function youthOf(s: Season): Youth[] {
  return s.youth ?? initialYouth(s.seed, s.sides[0].id, s.year, staffOf(s, s.sides[0].id).academy, regionBonus(s.sides[0].id));
}
