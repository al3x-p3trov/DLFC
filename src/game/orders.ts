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
 * Player instructions and the team talk. An instruction nudges one starter's pace and stamina
 * (attack runs more, defend holds); the team talk nudges the whole eleven for the next match.
 * Everything stays inside the match engine's 0.8 to 1.2 range.
 */

import type { ClubSide, Starter } from '../sim/clubs';

/** What the manager tells a player to do. */
export const INSTRUCTIONS = ['attack', 'balanced', 'defend'] as const;
export type Instruction = (typeof INSTRUCTIONS)[number];

/** Talks before a match. */
export const TALKS = ['calm', 'praise', 'demand'] as const;
export type Talk = (typeof TALKS)[number];

/** Display names. */
export const INSTRUCTION_NAMES: Record<Instruction, string> = { attack: 'Get forward', balanced: 'Balanced', defend: 'Stay back' };
export const TALK_NAMES: Record<Talk, string> = { calm: 'Stay calm', praise: 'Praise the team', demand: 'Demand more' };

const FACTORS: Record<Instruction, { speed: number; drain: number }> = {
  attack: { speed: 1.02, drain: 1.05 },
  balanced: { speed: 1, drain: 1 },
  defend: { speed: 0.99, drain: 0.96 },
};
const TALK_FACTORS: Record<Talk, { speed: number; drain: number }> = {
  calm: { speed: 1, drain: 0.99 },
  praise: { speed: 1, drain: 0.98 },
  demand: { speed: 1.01, drain: 1.03 },
};
const clamp = (n: number): number => Math.max(0.8, Math.min(1.2, n));

/** The side with each starter's instruction and the team talk applied. */
export function applyOrders(side: ClubSide, instructions: Readonly<Record<string, Instruction>> | undefined, talk: Talk | undefined): ClubSide {
  if (!instructions && !talk) return side;
  const t = talk ? TALK_FACTORS[talk] : { speed: 1, drain: 1 };
  const starters = side.starters.map((p): Starter => {
    const f = FACTORS[instructions?.[p.uid] ?? 'balanced'];
    return { ...p, speed: clamp(p.speed * f.speed * t.speed), drain: clamp(p.drain * f.drain * t.drain) };
  });
  return { ...side, starters };
}
