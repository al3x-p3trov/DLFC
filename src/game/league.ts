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
import { fixturesPerMatchday, matchdayCount, MAX_LEAGUE_CLUBS, MIN_LEAGUE_CLUBS, scheduleOf } from './fixtures';
import { scoutMode, type ScoutMode } from './scouting';
import { stadiumNameOf, ticketPriceOf } from './clubInfo';
import { initializeAbility, withClubTier } from './playerAbility';
import { agePlayer, ageSide, progressInactiveWeek, progressMatchday } from './playerProgression';
import { advanceCareerPyramid, type CareerPyramid } from './careerPyramid';
import { intake } from './academy';
import { ageContracts, aiSignFree } from './contracts';
import { regionBonus } from './regions';
import { academyTeams, advanceYouth, initialYouth, reserveIntake, type Youth } from './youth';
import { bestXI, fixtureNet, createMarket, rolloverMarket, ovrOf, squadOf, staffOf, limitSquad, type Market } from './market';
import { boardSummer, type Board } from './board';
import { loadOf, trainingOf, trainingSummer } from './training';
import { availableSide, updateCondition, reportsFor, FULL_MATCH_MINUTES, type ConditionBook, type Mentality, type PlayerReport } from './condition';

import { quickResult } from './quickMatch';
import { applyOrders, type Instruction, type Talk } from './orders';
import type { Honour } from './clubLife';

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
  version: 2;
  year: number;
  seed: number;
  format: MatchFormat;
  sides: ClubSide[];
  log: Result[];
  /** Scouting speed selected at career creation, fixed for the lifetime of the save. */
  readonly scoutMode?: ScoutMode;
  start?: ConditionBook;
  mentality?: Mentality;
  /** Budgets, staff and deals; derived totals live in `market.ts`. Absent in older saves. */
  market?: Market;
  /** The country's league ladder, including inactive divisions. */
  pyramid?: CareerPyramid;
  /** Number of clubs in the division in which the manager last finished. */
  lastLeagueSize?: number;
  /** Tier the managed club finished in last season, before promotion or relegation. */
  lastTier?: number;
  /** Zero-based finishing position of the managed club last season; absent before the first season ends. */
  lastFinish?: number;
  /** The managed club's youth ladder, U9 to U21; absent until the first summer (see {@link youthOf}). */
  youth?: Youth[];
  /** True after resigning, until another club's job is accepted. */
  unemployed?: boolean;
  /** The board's record: confidence, reputation, press answers and warnings (see `board.ts`). */
  board?: Board;
  /** Line-ups the manager saved (see `lineups.ts`). */
  lineups?: { name: string; formation: number; starters: string[] }[];
  /** The captain's uid, if the manager named one. */
  captain?: string;
  /** Squad ranks the manager set, by uid (see `lineups.ts`). */
  ranks?: Record<string, 'key' | 'first' | 'rotation' | 'prospect'>;
  /** Sell-on clauses owed on players signed with one, by uid (see `finance.ts`). */
  sellOns?: Record<string, { club: string; pct: number }>;
  /** Classic mode: money is never short (chosen when the career starts). */
  readonly classic?: boolean;
  /** Player instructions by uid (see `orders.ts`). */
  instructions?: Record<string, Instruction>;
  /** The talk before the next match; cleared when a result is recorded. */
  talk?: Talk;
  /** One line per finished season of the managed club, oldest first (see `clubLife.ts`). */
  honours?: Honour[];
};
/** Squad condition after the results recorded so far. */
export function conditionAt(s: Season): ConditionBook {
  const book: ConditionBook = { ...s.start };
  for (const r of s.log) updateCondition(book, r.reports ?? [], r.seed);
  return book;
}
export function createSeason(sides: ClubSide[], format: MatchFormat, seed: number, scouting: ScoutMode = 'normal', tier = 1): Season {
  if (sides.length < MIN_LEAGUE_CLUBS || sides.length > MAX_LEAGUE_CLUBS || new Set(sides.map((s) => s.id)).size !== sides.length) {
    throw Error('A league needs 2 to 32 different clubs.');
  }
  const players = sides.flatMap(squadOf);
  if (new Set(players.map((p) => p.uid)).size !== players.length) throw Error('A player belongs to more than one club.');
  const limited = sides.map((side) =>
    limitSquad(
      withClubTier(
        {
          ...side,
          starters: side.starters.map(initializeAbility),
          bench: side.bench.map(initializeAbility),
          stadiumName: stadiumNameOf(side),
          ticketPrice: ticketPriceOf(side),
        },
        side.leagueTier ?? tier,
      ),
    ),
  );
  const clubs = limited.map((entry) => entry.side);
  const pool = limited.flatMap((entry) => entry.released);
  return {
    version: 2,
    year: 1,
    seed,
    format,
    sides: clubs,
    log: [],
    scoutMode: scouting,
    market: { ...createMarket(clubs), ...(pool.length ? { pool } : {}) },
  };
}
/** Format a one-based league position, including teens and places above fourth. */
export function ordinal(place: number): string {
  const teens = place % 100 >= 11 && place % 100 <= 13;
  return place + (teens ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th'));
}

/** League standings in points, goal difference, goals scored and stable club order. */
export function standings(s: Season) {
  const schedule = scheduleOf(s);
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
  const schedule = scheduleOf(s);
  const i = s.log.length;
  if (i >= schedule.length) throw Error('Season complete');
  const [h, a] = schedule[i];
  const reverse = a === 0;
  const book = conditionAt(s);
  // Only the managed club (side 0) follows the chosen mentality; others play balanced.
  const ready = (k: number) => {
    const side = availableSide(s.sides[k], book, k === 0 ? (s.mentality ?? 'balanced') : 'balanced');
    return k === 0 ? applyOrders(side, s.instructions, s.talk) : side;
  };
  const teams: Fixture = reverse ? [ready(a), ready(h)] : [ready(h), ready(a)];
  return { teams, reverse, index: i, seed: s.seed + i, managed: h === 0 || a === 0 };
}
export function record(s: Season, result: Result): Season {
  const index = s.log.length;
  if (index >= scheduleOf(s).length) throw Error('Season complete');
  if (index !== result.index || result.seed !== s.seed + index || result.score.length !== 2 || !result.score.every((v) => Number.isSafeInteger(v) && v >= 0))
    throw Error('Stale or invalid result');
  // A team talk is for one match only.
  const { talk: _talk, ...rest } = s;
  void _talk;
  return { ...rest, log: [...s.log, result] };
}
/** A prepared background fixture using the same event, money and condition data as a played match. */
function quickFixture(s: Season, index: number, book: ConditionBook, mode: 'sim' | 'holiday'): Result {
  const [h, a] = scheduleOf(s)[index];
  const home = availableSide(s.sides[h], book);
  const away = availableSide(s.sides[a], book);
  const seed = s.seed + index;
  const result = quickResult(home, away, seed);
  const staff = [staffOf(s, home.id), staffOf(s, away.id)];
  const reports = result.reports.flatMap((entries, i) => entries.map((r) => ({ ...r, care: { physio: staff[i].physio, coach: staff[i].coach } })));
  return {
    index,
    seed,
    mode,
    score: result.score,
    goals: result.goals,
    reports,
    money: [fixtureNet(home, staff[0], result.score[0], result.score[1]), fixtureNet(away, staff[1], result.score[1], result.score[0])],
  };
}

/**
 * Commit the match the manager played or simulated, then resolve the rest of the same matchday.
 * A bye starts with a quick fixture and uses the same path for all the other clubs.
 */
export function recordMatchday(s: Season, result: Result): Season {
  let after = record(s, result);
  const book = conditionAt(s);
  updateCondition(book, result.reports ?? [], result.seed);
  const perDay = fixturesPerMatchday(s.sides.length);
  const end = Math.min(scheduleOf(s).length, (Math.floor(result.index / perDay) + 1) * perDay);
  for (let index = result.index + 1; index < end; index++) {
    const background = quickFixture(after, index, book, result.mode === 'holiday' ? 'holiday' : 'sim');
    after = record(after, background);
    updateCondition(book, background.reports ?? [], background.seed);
  }
  return progressMatchday(after, result.index);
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
  const pair = scheduleOf(s)[s.log.length];
  if (!pair) throw Error('Season complete');
  if (!pair.includes(0)) return quickFixture(s, s.log.length, conditionAt(s), mode);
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
  if (old.log.length !== scheduleOf(old).length) throw Error('Finish this season first');
  // Retraining steps up before the summer's other changes; ability growth happened each week.
  const s = trainingSummer(old);
  // The summer break heals knocks and fitness and clears card counts; suspensions still carry over.
  const start: ConditionBook = {};
  for (const [uid, c] of Object.entries(conditionAt(s))) if (c.banned > 0) start[uid] = { fitness: 100, injured: 0, banned: c.banned, yellows: 0 };
  const verdict = boardSummer(old);
  const { sides: home, market } = rolloverMarket(s);
  // Summer: players get older or retire, then each academy delivers its prospects.
  // Players the managed club lets go become free agents until next summer.
  const pool: Starter[] = [];
  const rivalReleases: Starter[] = [];
  let youth = s.youth;
  const sides = home.map((side, i) => {
    // Contracts run down first: the managed club can lose players, the computer clubs renew.
    const aged = ageContracts(side, i === 0 && !s.unemployed);
    if (i === 0) pool.push(...aged.left.map(agePlayer).filter((p): p is Starter => p !== undefined));
    let x = ageSide(aged.side);
    let prospects = reserveIntake(academyTeams(x, home, market.staff[x.id].academy));
    if (i === 0 && !s.unemployed) {
      // The managed club's players come up through the youth ladder instead of a direct intake.
      const staff = market.staff[x.id];
      const step = advanceYouth(
        youthOf(s),
        s.seed,
        x.id,
        s.year + 1,
        staff.academy,
        staff.training,
        regionBonus(x.id),
        academyTeams(s.sides[0], s.sides, staff.academy),
        new Map(squadOf(s.sides[0]).map((p) => [p.uid, ovrOf(p)])),
      );
      youth = step.youth;
      x = { ...x, bench: [...x.bench, ...step.graduates] };
      prospects = 0;
    }
    // The formation's roles come from the club's lineup before the summer, which a loan return may have shortened.
    const before = s.sides.find((o) => o.id === x.id)!.starters.map((p) => p.role);
    const shape = i === 0 ? (FORMATIONS[s.format][x.formation ?? 1]?.slots ?? []).map((slot) => slot.role) : before;
    // Use the formation's roles when the squad can fill them; otherwise keep the roles of the eleven.
    const covered = (['GK', 'DEF', 'MID', 'FWD'] as const).every((r) => squadOf(x).filter((p) => p.role === r).length >= shape.filter((q) => q === r).length);
    const roles = shape.length === before.length && covered ? shape : before;
    const intakeResult = intake(x, s.seed, s.year + 1, market.staff[x.id].academy, roles, prospects);
    (i === 0 ? pool : rivalReleases).push(...intakeResult.released);
    return intakeResult.side;
  });
  // Inactive divisions keep their squad identities and get a summer intake as well.
  const inactive = (s.pyramid?.divisions ?? []).map((division) => {
    let played = division;
    for (let week = matchdayCount(s.sides.length); division.clubs.length && week < matchdayCount(division.clubs.length); week++) {
      played = progressInactiveWeek(s, played, week);
    }
    return {
      ...played,
      clubs: played.clubs.map((side) => {
        const staff = market.staff[side.id];
        const roles = side.starters.map((p) => p.role);
        const aged = ageSide(ageContracts(side, false).side);
        const next = intake(aged, s.seed, s.year + 1, staff.academy, roles, reserveIntake(academyTeams(side, played.clubs, staff.academy)));
        rivalReleases.push(...next.released);
        return next.side;
      }),
    };
  });
  // Computer clubs can sign the old pool and newly released rivals. Managed-club departures
  // remain available to the manager through the coming season.
  const oldPool = (s.market?.pool ?? []).map(agePlayer).filter((p): p is Starter => p !== undefined);
  const signed = aiSignFree(sides, [...oldPool, ...rivalReleases], market.budgets, 0);
  const hired = new Set(signed.signed.map((entry) => entry.player.uid));
  pool.push(...rivalReleases.filter((p) => !hired.has(p.uid)));
  const table = standings(s);
  const placement = advanceCareerPyramid(
    s,
    signed.sides,
    inactive,
    table.map((row) => ({ ...row, id: s.sides[row.i].id })),
  );
  const remaining = new Set([...placement.sides.flatMap(squadOf), ...pool].map((p) => p.uid));
  for (const uid of Object.keys(start)) if (!remaining.has(uid)) delete start[uid];
  const lastFinish = table.findIndex((row) => row.i === 0);
  return {
    ...s,
    sides: placement.sides,
    ...(placement.pyramid ? { pyramid: placement.pyramid, lastTier: s.pyramid!.activeTier } : {}),
    lastLeagueSize: s.sides.length,
    youth,
    market: { ...market, budgets: signed.budgets, pool },
    scoutMode: scoutMode(s),
    lastFinish,
    honours: [...(s.honours ?? []), { year: s.year, club: s.sides[0].name, finish: lastFinish, clubs: s.sides.length, tier: s.pyramid?.activeTier ?? 1 }].slice(
      -60,
    ),
    board: verdict.board,
    ...(verdict.sacked ? { unemployed: true, mentality: 'balanced' as const } : {}),
    year: s.year + 1,
    seed: s.seed + scheduleOf(s).length,
    log: [],
    start,
  };
}

/** Formations the managed club can pick, by index into `FORMATIONS[season.format]`, with their names. */
export const formationChoices = (s: Season): { index: number; name: string }[] => FORMATIONS[s.format].map((f, index) => ({ index, name: f.name }));

/**
 * Change the managed club's formation. Only the shape changes: the same eleven stay on the pitch, moved
 * to the slots that suit them best (a defender keeps a defender's slot where the new shape has one).
 * Anyone left in a slot of another role is flagged by {@link lineupIssues}, for you to fix.
 */
export function setFormation(s: Season, index: number): { ok: true; season: Season } | { ok: false; reason: string } {
  const formation = FORMATIONS[s.format][index];
  if (!formation) return { ok: false, reason: 'Unknown formation.' };
  const side = s.sides[0];
  const roles = formation.slots.map((slot) => slot.role);
  const left = [...side.starters];
  const placed: (Starter | undefined)[] = roles.map(() => undefined);
  roles.forEach((role, i) => {
    const at = left.findIndex((p) => p.role === role);
    if (at >= 0) placed[i] = left.splice(at, 1)[0];
  });
  const starters = placed.map((p) => p ?? left.shift()!);
  return { ok: true, season: { ...s, sides: s.sides.map((x, i) => (i === 0 ? { ...x, starters, formation: index } : x)) } };
}

/** A slot of the managed club's line-up where the player is not of the slot's role. */
export interface LineupIssue {
  slot: number;
  expected: Starter['role'];
  player: Starter;
}

/** Slots of the managed club's eleven filled by a player of another role: the "!" marks on the tactics screen. */
export function lineupIssues(s: Season): LineupIssue[] {
  const side = s.sides[0];
  const slots = FORMATIONS[s.format][side.formation ?? 1]?.slots ?? [];
  return side.starters.flatMap((player, slot) => (slots[slot] && player.role !== slots[slot].role ? [{ slot, expected: slots[slot].role, player }] : []));
}

/** Put a player into a slot of the eleven; whoever was there goes to his place (a swap) or to the bench. */
export function setSlot(s: Season, slot: number, uid: string): { ok: true; season: Season } | { ok: false; reason: string } {
  const side = s.sides[0];
  if (!Number.isInteger(slot) || slot < 0 || slot >= side.starters.length) return { ok: false, reason: 'No such position.' };
  const at = side.starters.findIndex((p) => p.uid === uid);
  const benchAt = side.bench.findIndex((p) => p.uid === uid);
  if (at < 0 && benchAt < 0) return { ok: false, reason: 'He is not in your squad.' };
  const starters = [...side.starters];
  const bench = [...side.bench];
  const out = starters[slot];
  if (at >= 0) {
    [starters[slot], starters[at]] = [starters[at], starters[slot]];
  } else {
    starters[slot] = bench[benchAt];
    bench.splice(benchAt, 1, out);
  }
  return { ok: true, season: { ...s, sides: s.sides.map((x, i) => (i === 0 ? { ...x, starters, bench } : x)) } };
}

/** Pick the best eleven for the current formation, or say which role the squad lacks. */
export function pickBestXI(s: Season): { ok: true; season: Season } | { ok: false; reason: string } {
  const side = s.sides[0];
  const roles = (FORMATIONS[s.format][side.formation ?? 1]?.slots ?? []).map((slot) => slot.role);
  try {
    return { ok: true, season: { ...s, sides: s.sides.map((x, i) => (i === 0 ? bestXI(x, squadOf(x), roles) : x)) } };
  } catch {
    return { ok: false, reason: 'You do not have enough players of every role for this shape.' };
  }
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
  const academy = staffOf(s, s.sides[0].id).academy;
  return s.youth ?? initialYouth(s.seed, s.sides[0].id, s.year, academy, regionBonus(s.sides[0].id), academyTeams(s.sides[0], s.sides, academy));
}
