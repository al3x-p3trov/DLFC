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
 * The club grounds: a grid of plots where facilities can be built. Each facility pays a little
 * every fixture the club plays after it opens (see `groundsIncome` in `market.ts`). Building is a
 * deal, so the budget, ledger and saves stay consistent.
 */

import type { Season } from './league';
import { balance, FACILITIES, GROUND_PLOTS, groundsOf, marketOf, type BidResult, type Deal, type FacilityKind } from './market';

/** Build a facility on an empty plot. */
export function build(s: Season, plot: number, kind: FacilityKind): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const f = FACILITIES[kind];
  if (!f) return { ok: false, reason: 'Unknown facility.' };
  if (!Number.isInteger(plot) || plot < 0 || plot >= GROUND_PLOTS) return { ok: false, reason: 'No such plot.' };
  if (groundsOf(s).some((g) => g.plot === plot)) return { ok: false, reason: 'That plot is already built on.' };
  const club = s.sides[0].id;
  if (balance(s, club) < f.cost) return { ok: false, reason: 'You cannot afford the ' + f.name.toLowerCase() + '.' };
  const deal: Deal = { kind: 'ground', uid: kind + '@' + plot, from: club, to: club, fee: f.cost, round: s.log.length };
  const m = marketOf(s);
  return { ok: true, season: { ...s, market: { ...m, deals: [...m.deals, deal] } }, message: f.name + ' built.' };
}

/** Income in k per fixture the grounds earn now. */
export const groundsRate = (s: Season): number => groundsOf(s).reduce((a, g) => a + FACILITIES[g.kind].income, 0);
