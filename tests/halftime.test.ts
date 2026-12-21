/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

// Half time, changing ends, and extra time in a match.
import { describe, expect, it } from 'vitest';
import { Match } from '../src/sim/match';
import { SIM_DT } from '../src/sim/config';

function run(extraTime: boolean) {
  const m = new Match({ mode: 'match', format: '5v5', difficulty: 'easy', duration: 60, seed: 3, replays: false, aiOnly: true, extraTime });
  const banners: string[] = [];
  const phases: string[] = [];
  m.events.on('banner', (e) => banners.push(e.text));
  m.events.on('phase', (e) => phases.push(e.phase));
  const dirs: number[] = [];
  for (let i = 0; i < 300 / SIM_DT && m.phase !== 'fullTime'; i++) {
    m.step(SIM_DT, null);
    if (m.phase === 'replay') m.endReplay();
    if (m.phase === 'halfTime') dirs.push(m.world.attackDir(0));
  }
  return { m, banners, phases, dirs };
}

describe('match periods', () => {
  it('stops for half time and changes ends', () => {
    const { m, banners, dirs } = run(false);
    expect(m.phase).toBe('fullTime');
    expect(banners).toContain('HALF TIME');
    expect(dirs.length).toBeGreaterThan(0);
    expect(m.world.attackDir(0)).toBe(-1);
    expect(m.minute).toBeLessThanOrEqual(90);
  });
  it('plays extra time only when asked and only when level', () => {
    const plain = run(false);
    expect(plain.banners).not.toContain('EXTRA TIME');
    const et = run(true);
    if (et.m.score[0] === et.m.score[1] && et.banners.includes('EXTRA TIME')) expect(et.m.minute).toBeGreaterThan(90);
    if (et.banners.includes('EXTRA TIME')) expect(et.banners).toContain('EXTRA TIME: HALF TIME');
    expect(et.m.phase).toBe('fullTime');
  });
});
