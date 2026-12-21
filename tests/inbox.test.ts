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
import { inbox, rumourAt } from '../src/game/inbox';
import { createSeason, next, record, type Season } from '../src/game/league';
import { askingPrice, bid, squadOf } from '../src/game/market';
import { selectSide, type Member } from '../src/sim/clubs';

const club = (name: string, k: number) =>
  selectSide(
    Array.from({ length: 16 }, (_, i): Member => [
      String(100 * k + i),
      name + ' ' + i,
      'L',
      'D',
      name,
      i ? 'STC' : 'GK',
      Array(47).fill(12),
      [i ? 1 : 20, ...Array(14).fill(12)],
      ['1', '0', '', '', 'f', '', '', ''],
    ]),
    '11v11',
  );
const start = () => createSeason(['A', 'B', 'C', 'D'].map(club), '11v11', 9);

it("only has the board's aims before anything happens, then reports results, cards and deals newest first", () => {
  let s: Season = start();
  expect(inbox(s).map((m) => m.kind)).toEqual(['board']);
  const f = next(s);
  const culprit = f.teams[0].starters[3].uid;
  s = record(s, { index: 0, seed: f.seed, mode: 'play', score: [2, 1], goals: [], reports: [{ uid: culprit, minutes: 90, yellow: 0, red: true }] });
  const target = squadOf(s.sides[1]).find((p) => !s.sides[1].starters.includes(p))!;
  const bought = bid(s, s.sides[0].id, target.uid, askingPrice(s, target));
  if (!bought.ok) throw Error(bought.reason);
  s = bought.season;
  const texts = inbox(s).map((m) => m.text);
  expect(texts[0]).toMatch(/^Signed .* for \d+k\.$/);
  expect(texts.some((t) => /^Won 2-1 at home to B\.$/.test(t))).toBe(true);
  expect(texts.some((t) => /is suspended for the next match/.test(t))).toBe(true);
  expect(inbox(s).map((m) => m.kind)).toContain('result');
});

it('announces the champions when the season is complete', () => {
  let s: Season = start();
  for (let i = 0; i < 12; i++) {
    const f = next(s);
    s = record(s, { index: i, seed: f.seed, mode: 'sim', score: [1, 0], goals: [] });
  }
  const kinds = inbox(s).map((m) => m.kind);
  expect(kinds).toContain('season');
  expect(kinds).toContain('board');
  expect(kinds.indexOf('board')).toBeLessThan(kinds.indexOf('season'));
});

it('brings repeatable transfer rumours about your players and rival players', () => {
  const s: Season = start();
  const a = Array.from({ length: 40 }, (_, i) => rumourAt(s, i + 1));
  expect(a).toEqual(Array.from({ length: 40 }, (_, i) => rumourAt(s, i + 1)));
  const found = a.filter((t): t is string => !!t);
  expect(found.length).toBeGreaterThan(0);
  expect(found.length).toBeLessThan(20);
  for (const t of found) expect(t).toMatch(/^Rumour: .*(monitoring|could be available)/);
  expect(found.some((t) => /monitoring/.test(t))).toBe(true);
  expect(found.some((t) => /could be available/.test(t))).toBe(true);
  expect(rumourAt({ ...s, sides: [s.sides[0]] }, 1)).toBeUndefined();
  // Rumours reach the inbox as their own kind once fixtures are played.
  let played: Season = s;
  for (let i = 0; i < 12; i++) {
    const f = next(played);
    played = record(played, { index: i, seed: f.seed, mode: 'sim', score: [1, 0], goals: [] });
  }
  const kinds = inbox(played).map((m) => m.kind);
  expect(kinds.includes('rumour')).toBe(Array.from({ length: 12 }, (_, i) => rumourAt(played, i + 1)).some(Boolean));
});
