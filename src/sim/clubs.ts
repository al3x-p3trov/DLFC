/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { FORMATIONS, type MatchFormat, type Role } from './config';
export type Member = [string, string, string, string, string, string, number[], number[], string[]];
export type Roster = { version: 2; fc?: Record<string, number[]>; players: Member[]; attributes: string[]; positions: string[] };
const positions = 'GK SW DL DC DR DM ML MC MR AML AMC AMR STC WBL WBR'.split(' ');
function validText(x: unknown) {
  return typeof x === 'string' && x.trim().length > 0 && x.length < 180 && !/[<>]/.test(x);
}
function ratings(x: unknown, n: number, min: number) {
  return Array.isArray(x) && x.length === n && x.every((v) => Number.isInteger(v) && v >= min && v <= 20);
}
export function parseRoster(json: string): Roster {
  const data = JSON.parse(json);
  if (
    data?.version !== 2 ||
    JSON.stringify(data.positions) !== JSON.stringify(positions) ||
    !Array.isArray(data.attributes) ||
    data.attributes.length !== 47 ||
    new Set(data.attributes).size !== 47 ||
    !data.attributes.every(validText) ||
    !Array.isArray(data.players) ||
    !data.players.length
  )
    throw Error('Schema');
  const ids = new Set<string>();
  for (const p of data.players) {
    if (
      !Array.isArray(p) ||
      p.length !== 9 ||
      !p.slice(0, 6).every(validText) ||
      !/^\d+$/.test(p[0]) ||
      ids.has(p[0]) ||
      !ratings(p[6], 47, 1) ||
      !ratings(p[7], 15, 0) ||
      !Array.isArray(p[8]) ||
      p[8].length !== 8 ||
      !p[8].every((x) => typeof x === 'string') ||
      !/^\d+$/.test(p[8][0])
    )
      throw Error('Player');
    ids.add(p[0]);
  }
  if (data.fc !== undefined) {
    if (!data.fc || typeof data.fc !== 'object' || Array.isArray(data.fc)) throw Error('Ratings');
    for (const [id, values] of Object.entries(data.fc)) {
      if (!ids.has(id) || !Array.isArray(values) || values.length !== 7 || !values.every((x) => Number.isInteger(x) && x > 0 && x <= 99)) throw Error('FC');
    }
  }
  if (data.attributes[5] !== 'Pace' || data.attributes[6] !== 'Stamina') throw Error('Attributes');
  return data;
}
export class RosterStore {
  current?: Roster;
  load(json: string) {
    this.current = parseRoster(json);
  }
}

/** `ovr` is the club-game strength, 20 to 99, from the player's best attributes; saves from before the market lack it. */
/** `years` is the seasons left on the contract; absent in saves from before contracts. */
/** `growth` is the number of summers a young player has left to improve; absent for established players. */
export type Starter = {
  uid: string;
  name: string;
  role: Role;
  speed: number;
  drain: number;
  ovr?: number;
  growth?: number;
  years?: number;
  /** Generated career age in years. */
  age?: number;
  /** Current career ability, 1 to 99; ovr is retained as a compatible mirror. */
  current?: number;
  /** Generated potential ceiling, at least current ability, at most 99. */
  potential?: number;
  /** Fractional progress towards the next ability point, between -1 and 1. */
  development?: number;
  /** Division tier used to value the player's registration; free agents keep their previous tier. */
  leagueTier?: number;
};
/** Strength from the mean of the player's fifteen best attributes (1 to 20 each), scaled to 20 to 99. */
export function strength(p: Member): number {
  const best = [...p[6]].sort((a, b) => b - a).slice(0, 15);
  return Math.max(20, Math.min(99, Math.round((best.reduce((a, b) => a + b, 0) / best.length) * 5)));
}
// Narrow range to retain the upstream balance and timing.
export function profile(p: Member) {
  return { speed: 1 + (p[6][5] - 12) * 0.005, drain: 1 - (p[6][6] - 12) * 0.012 };
}
/** `formation` indexes `FORMATIONS[format]`; absent means the default (index 1, 4-4-2 in 11v11). */
/** Players a manager has named for set pieces, by uid. A named player who is not on the pitch is ignored. */
export type Takers = { penalty?: string; freeKick?: string; corner?: string };
export type ClubSide = {
  name: string;
  id: string;
  short: string;
  bench: Starter[];
  starters: Starter[];
  formation?: number;
  takers?: Takers;
  /** Name of the ground, set when a career starts. */
  stadiumName?: string;
  /** Whether this is an affiliated reserve side, ineligible for promotion to the top flight. */
  reserve?: boolean;
  /** Price of a standard ticket in game currency units. */
  ticketPrice?: number;
  /** Current division tier, independent of the original club ID. */
  leagueTier?: number;
};
export type Fixture = [ClubSide, ClubSide];
const lanes: Record<Role, number[]> = { GK: [0], DEF: [1, 2, 3, 4, 13, 14], MID: [5, 6, 7, 8, 9, 10, 11], FWD: [12, 9, 11] };
/** A roster member as a bench player, in the role his position ratings suit best. */
export function benchStarter(p: Member): Starter {
  const role: Role =
    p[7][0] >= 15
      ? 'GK'
      : (['DEF', 'MID', 'FWD'] as Role[]).sort((a, b) => Math.max(...lanes[b].map((i) => p[7][i])) - Math.max(...lanes[a].map((i) => p[7][i])))[0];
  return { ...profile(p), uid: p[0], name: p[1], role, ovr: strength(p) };
}
export function selectSide(pool: Member[], format: MatchFormat): ClubSide {
  const formation = FORMATIONS[format][1] ?? FORMATIONS[format][0];
  const available = new Set(pool);
  if (available.size < formation.slots.length) throw Error('Too few players for ' + format + '. Choose a smaller format.');
  const starters = formation.slots.map(({ role, fz }) => {
    const lane = role === 'DEF' ? (fz < -0.5 ? 2 : fz > 0.5 ? 4 : 3) : role === 'MID' ? (fz < -0.5 ? 6 : fz > 0.5 ? 8 : 7) : role === 'FWD' ? 12 : 0;
    const rank = (p: Member) =>
      Math.max(...lanes[role].map((i) => p[7][i])) * 100 + p[7][lane] * 10 + p[6].reduce((a, b) => a + b, 0) / 47 + (p[8][1] === '0' ? 4 : 0);
    const best = [...available].filter((p) => (role === 'GK' ? p[7][0] >= 15 : p[7][0] < 15)).sort((a, b) => rank(b) - rank(a))[0];
    if (!best) throw Error(role === 'GK' ? 'No eligible goalkeeper.' : 'Too few outfield players for ' + format + '.');
    available.delete(best);
    return { ...profile(best), uid: best[0], name: best[1], role, ovr: strength(best) };
  });
  const name = pool[0][4];
  return {
    name,
    ...(pool.every((p) => p[8][1] !== '0') ? { reserve: true } : {}),
    short:
      name
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 3) || 'FC',
    id: 'club-' + JSON.stringify(pool[0].slice(2, 5)),
    bench: [...available].map(benchStarter),
    starters,
  };
}
export function fixture(a: Member[], b: Member[], format: MatchFormat): Fixture {
  const pair: Fixture = [selectSide(a, format), selectSide(b, format)];
  if (pair[0].id === pair[1].id) throw Error('Choose two different clubs.');
  const all = pair.flatMap((s) => [...s.starters, ...s.bench]);
  if (new Set(all.map((p) => p.uid)).size !== all.length) throw Error('Duplicate player.');
  if (pair[0].short === pair[1].short) pair[1].short = pair[1].short.slice(0, 2) + '2';
  return pair;
}
