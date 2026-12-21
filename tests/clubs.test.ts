/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { it, expect } from 'vitest';
import { RosterStore, type Member } from '../src/sim/clubs';
function member(i: number): Member {
  return [
    String(i),
    'Player ' + i,
    'Country',
    'League',
    'Club',
    'GK',
    Array(47).fill(10),
    [20, ...Array(14).fill(1)],
    ['123', '0', '', '', 'false', '', '', ''],
  ];
}
const data = {
  version: 2,
  positions: 'GK SW DL DC DR DM ML MC MR AML AMC AMR STC WBL WBR'.split(' '),
  attributes: Array.from({ length: 47 }, (_, i) => (i === 5 ? 'Pace' : i === 6 ? 'Stamina' : 'Attribute ' + i)),
  players: [member(1)],
};
it('keeps the previous roster after invalid imports', () => {
  const store = new RosterStore();
  store.load(JSON.stringify(data));
  const previous = store.current;
  const bad = member(2);
  bad[7][0] = 21;
  for (const json of [
    '{',
    'null',
    JSON.stringify({ ...data, players: [] }),
    JSON.stringify({ ...data, players: [member(1), member(1)] }),
    JSON.stringify({ ...data, players: [bad] }),
  ]) {
    expect(() => store.load(json)).toThrow();
    expect(store.current).toBe(previous);
  }
});

import { fixture } from '../src/sim/clubs';
function squad(offset: number) {
  return Array.from({ length: 11 }, (_, i) => {
    const p = member(offset + i);
    p[4] = 'Club ' + offset;
    if (i) {
      p[7][0] = 1;
      p[7][i < 5 ? 3 : i < 9 ? 7 : 12] = 20;
    }
    return p;
  });
}
it('blocks incomplete or identical sides and duplicate IDs', () => {
  const a = squad(0),
    b = squad(20);
  expect(() => fixture(a, a, '5v5')).toThrow();
  expect(() => fixture(a, b.slice(1), '5v5')).toThrow();
  expect(() => fixture(a, b.slice(0, 9), '11v11')).toThrow();
  b[0][0] = a[0][0];
  expect(() => fixture(a, b, '11v11')).toThrow();
});

import { Match } from '../src/sim/match';
for (const format of ['3v3', '5v5', '11v11'] as const)
  it('binds two real lineups to ' + format + ' without affecting national teams', () => {
    const pair = fixture(squad(0), squad(20), format);
    const opts = { mode: 'match', duration: 60, format, difficulty: 'medium' } as const;
    const game = new Match({ ...opts, clubFixture: pair });
    expect(game.world.players.map((p) => p.name)).toEqual(pair.flatMap((s) => s.starters.map((p) => p.name)));
    expect(game.world.players.filter((p) => p.isGK)).toHaveLength(2);
    expect(new Set(game.world.players.map((p) => p.clubPlayerId)).size).toBe(game.world.players.length);
    expect(new Match(opts).world.players.every((p) => !p.clubPlayerId)).toBe(true);
  });

import { runFor } from './helpers';
it('finishes a club match and restricts substitutions', () => {
  const home = squad(0);
  home.push(
    ...squad(40).map((p) => {
      p[4] = home[0][4];
      return p;
    }),
  );
  const clubFixture = fixture(home, squad(20), '11v11');
  const game = new Match({ mode: 'match', duration: 30, format: '11v11', difficulty: 'medium', aiOnly: true, replays: false, clubFixture });
  const subs = game.subOptions()!;
  const next = subs.bench.find((b) => b.role !== 'GK')!;
  expect(game.substitute(0, next.uid)).toBe(false);
  expect(game.substitute(1, next.uid)).toBe(true);
  expect(game.world.players[1].name).toBe(next.name);
  expect(game.substitute(2, next.uid)).toBe(false);
  for (let i = 2; i <= 5; i++) expect(game.substitute(i, game.subOptions()!.bench.find((b) => b.role !== 'GK')!.uid)).toBe(true);
  expect(game.subOptions()).toBeNull();
  runFor(game, 100);
  expect(game.phase).toBe('fullTime');
  expect(game.score[0] + game.score[1]).toBe(game.goalLog.length);
});

it('retains the original scorer after a change', () => {
  const home = squad(0);
  home.push(squad(40)[1]);
  const clubFixture = fixture(home, squad(20), '11v11');
  const game = new Match({ mode: 'match', duration: 30, format: '11v11', difficulty: 'medium', aiOnly: true, replays: false, clubFixture });
  game.world.lastTouchId = 1;
  game.world.lastTouchTeam = 0;
  const scorer = game.world.players[1].name;
  game['onGoal'](0);
  expect(game.substitute(1, clubFixture[0].bench[0].uid)).toBe(true);
  expect(game.goalLog[0].scorerName).toBe(scorer);
});

import { profile } from '../src/sim/clubs';
it('bounds imported pace and stamina changes', () => {
  const p = member(0);
  p[6].fill(12);
  expect(profile(p)).toEqual({ speed: 1, drain: 1 });
  p[6].fill(20);
  expect(profile(p).speed).toBeCloseTo(1.04);
  expect(profile(p).drain).toBeLessThan(1);
  p[6].fill(1);
  expect(profile(p).speed).toBeGreaterThan(0.94);
  expect(profile(p).drain).toBeLessThan(1.14);
});
