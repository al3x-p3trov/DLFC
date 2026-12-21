/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { worldSeason } from '../src/game/cups';
import type { Pyramid } from '../src/game/pyramid';
import { withGeneratedTiers } from '../src/game/pyramid';
import { clearWorld, honours, loadWorld, MAX_HISTORY, parseWorld, saveWorld, type WorldRecord } from '../src/game/worldSave';

type G = { localStorage?: unknown };
let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  (globalThis as G).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
});
afterEach(() => void delete (globalThis as G).localStorage);

const world = (): Pyramid[] =>
  ['A', 'B'].map((country, k) =>
    withGeneratedTiers(
      {
        country,
        divisions: [1, 2].map((tier) => ({
          name: country + ' D' + tier,
          tier,
          clubs: Array.from({ length: 10 }, (_, i) => ({ id: country + tier + i, name: country + ' ' + tier + '.' + i, strength: 70 - tier * 6 - i - k })),
        })),
      },
      k,
    ),
  );
const record = (): WorldRecord => {
  const { pyramids, result } = worldSeason(world(), 1);
  return { version: 1, year: 2, pyramids, history: [honours(1, result)] };
};

describe('saved world', () => {
  it('round-trips through storage and carries on identically', () => {
    const r = record();
    expect(saveWorld(r)).toBe(true);
    const back = loadWorld()!;
    expect(back).toEqual(r);
    expect(worldSeason(back.pyramids, back.year).result).toEqual(worldSeason(r.pyramids, r.year).result);
  });
  it('is forgotten on request and absent at first', () => {
    expect(loadWorld()).toBeUndefined();
    saveWorld(record());
    clearWorld();
    expect(loadWorld()).toBeUndefined();
  });
  it('keeps only the newest years', () => {
    const r = record();
    saveWorld({
      ...r,
      history: Array.from({ length: MAX_HISTORY }, () => r.history[0])
        .concat(r.history[0])
        .map((h, i) => ({ ...h, year: i + 1 })),
    });
    // The cap is applied when saving; loading a record that is over it is refused.
    expect(loadWorld()?.history).toHaveLength(MAX_HISTORY);
  });
  it('refuses anything a valid game could not have written, and keeps a recovery copy', () => {
    const r = record();
    const bad: unknown[] = [
      null,
      'x',
      { ...r, version: 2 },
      { ...r, year: 0 },
      { ...r, year: 1.5 },
      { ...r, pyramids: [] },
      { ...r, history: 'no' },
      { ...r, pyramids: [{ ...r.pyramids[0], country: '' }] },
      { ...r, pyramids: [r.pyramids[0], r.pyramids[0]] },
      { ...r, pyramids: [{ ...r.pyramids[0], divisions: [{ ...r.pyramids[0].divisions[0], tier: 2 }] }] },
      {
        ...r,
        pyramids: [
          {
            ...r.pyramids[0],
            divisions: [
              {
                ...r.pyramids[0].divisions[0],
                clubs: [
                  { id: 'x', name: 'x', strength: 500 },
                  { id: 'y', name: 'y', strength: 50 },
                ],
              },
            ],
          },
        ],
      },
      {
        ...r,
        pyramids: [
          {
            ...r.pyramids[0],
            divisions: [
              {
                ...r.pyramids[0].divisions[0],
                clubs: [
                  { id: 'x', name: 'x', strength: 50 },
                  { id: 'x', name: 'y', strength: 50 },
                ],
              },
            ],
          },
        ],
      },
      { ...r, history: [{ year: 1, continental: '', countries: [] }] },
      { ...r, history: Array.from({ length: MAX_HISTORY + 1 }, () => r.history[0]) },
    ];
    for (const b of bad) expect(parseWorld(JSON.parse(JSON.stringify(b ?? null)))).toBeUndefined();
    store.set('dreamfc-world-v1', JSON.stringify({ ...r, year: -3 }));
    expect(loadWorld()).toBeUndefined();
    expect(store.get('dreamfc-world-v1:corrupt')).toContain('-3');
  });
});
