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
import { schedule, standings, createSeason, record, rollover, next, simulate } from '../src/game/league';
import { selectSide, type Member } from '../src/sim/clubs';
const sides = ['East', 'North', 'West', 'South'].map((name, k) =>
  selectSide(
    Array.from({ length: 11 }, (_, i): Member => [
      String(11 * k + i),
      'Player ' + i,
      'Land',
      'Division',
      name,
      i ? 'STC' : 'GK',
      Array(47).fill(12),
      [i ? 1 : 20, ...Array(14).fill(12)],
      ['123', '0', '', '', 'false', '', '', ''],
    ]),
    '11v11',
  ),
);
it('creates six balanced rounds and commits each fixture once', () => {
  let s = createSeason(sides, '11v11', 17);
  expect(new Set(schedule.map((pair) => pair.join())).size).toBe(12);
  for (let r = 0; r < 6; r++) expect(new Set(schedule.slice(r * 2, r * 2 + 2).flat()).size).toBe(4);
  for (let i = 0; i < 12; i++) {
    const { index, seed } = next(s);
    const result = { index, seed, mode: 'play' as const, score: [1, 0] as [number, number], goals: [] };
    s = record(s, result);
    expect(() => record(s, result)).toThrow();
  }
  expect(standings(s).every((row) => row.pts === 9 && row.gf === 3 && row.ga === 3 && row.p === 6)).toBe(true);
  expect(rollover(s).log).toHaveLength(0);
});
it('uses the same seeded match for holiday and sim', () => {
  const s = createSeason(sides, '11v11', 78);
  const a = simulate(s, 'sim'),
    b = simulate(s, 'holiday');
  expect(a.score).toEqual(b.score);
  expect(a.goals).toEqual(b.goals);
}, 20000);

import { validateSave } from '../src/game/leagueSave';
it('restores a saved result and rejects duplicate events and invalid player ratings', () => {
  const s = createSeason(sides, '11v11', 72);
  const game = record(s, { index: 0, seed: 72, score: [0, 0], goals: [], mode: 'play' });
  expect(validateSave(JSON.parse(JSON.stringify(game)))).toEqual(game);
  expect(() => validateSave({ ...game, log: [...game.log, ...game.log] })).toThrow();
  const bad = structuredClone(game);
  bad.sides[1].starters[0].speed = 8;
  expect(() => validateSave(bad)).toThrow();
});
