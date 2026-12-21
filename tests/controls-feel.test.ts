/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { describe, expect, it } from 'vitest';
import { LARGE_PITCH_NEARNESS } from '../src/render/camera';
import { RADAR_SIZE } from '../src/ui/ui';
import { SKILL_TAP } from '../src/input/touch';
import { STICKY_DRIBBLE } from '../src/sim/world';

describe('control feel constants', () => {
  it('keeps the full-size camera closer, the dribble stickier and the skill tap short', () => {
    expect(LARGE_PITCH_NEARNESS).toBeLessThan(1);
    expect(LARGE_PITCH_NEARNESS).toBeGreaterThan(0.5);
    expect(RADAR_SIZE.w).toBeGreaterThan(200);
    expect(STICKY_DRIBBLE).toBeLessThan(1);
    expect(SKILL_TAP).toBeGreaterThan(0.1);
    expect(SKILL_TAP).toBeLessThan(0.4);
  });
});
