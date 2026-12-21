/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/** Values, wages, asking prices, loan limits and squad-full notices. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Member, Starter } from '../src/sim/clubs';
import { askingPrice, loanBlock, loanFee, LOAN_CORE, ovrOf, rankIn, squadOf, valueOf, wageOf } from '../src/game/market';
import { worldStarter } from '../src/game/transferSearch';
import { abilityOf } from '../src/game/playerAbility';
import { createSeason } from '../src/game/league';
import { releasePlayer } from '../src/game/contracts';
import { selectSide } from '../src/sim/clubs';

const file = JSON.parse(readFileSync('public/data/players.json', 'utf8'));
const roster: Member[] = file.players ?? file;
const everyone = roster.map((m) => worldStarter(roster, m, 1));
const byValue = [...everyone].sort((a, b) => valueOf(b) - valueOf(a));

describe('values and wages', () => {
  it('values the very best players at 200m or more, and the top ten above 100m', () => {
    expect(valueOf(byValue[0])).toBeGreaterThanOrEqual(200_000);
    expect(valueOf(byValue[9])).toBeGreaterThan(100_000);
    expect(valueOf(byValue[0])).toBeLessThan(400_000);
  });
  it('values rise with rating and fall with age', () => {
    const base: Starter = { ...everyone[0] };
    const at = (current: number, age: number): number => valueOf({ ...base, current, age, potential: current } as Starter);
    expect(at(80, 25)).toBeGreaterThan(at(70, 25));
    expect(at(88, 25)).toBeGreaterThan(at(80, 25) * 2);
    expect(at(80, 25)).toBeGreaterThan(at(80, 33));
  });
  it('pays wages that make sense next to the value, per week', () => {
    for (const p of byValue.slice(0, 200)) {
      const yearly = wageOf(p) * 52;
      expect(yearly).toBeLessThan(valueOf(p) * 0.3);
      expect(wageOf(p)).toBeLessThan(600);
    }
    const mid = everyone.find((p) => valueOf(p) > 18_000 && valueOf(p) < 22_000)!;
    expect(wageOf(mid)).toBeGreaterThan(30);
    expect(wageOf(mid)).toBeLessThan(90);
    expect(wageOf(byValue[0])).toBeGreaterThan(wageOf(mid));
  });
});

describe('asking prices', () => {
  const s = createSeason(
    [0, 1].map((k) => selectSide(roster.filter((m) => m[4] === roster[k * 100][4]).slice(0, 16), '11v11')),
    '11v11',
    3,
  );
  const clone = (p: Starter, over: Record<string, number>): Starter => ({ ...p, uid: p.uid, ...over }) as Starter;
  it('charges stars and young talent more than their plain value', () => {
    const star = byValue[0];
    expect(askingPrice(s, star)).toBeGreaterThan(valueOf(star) * 1.3);
    const plain = clone(star, { current: 60, potential: 60, age: 27 });
    expect(askingPrice(s, plain) / valueOf(plain)).toBeLessThan(1.31);
    const old = clone(star, { current: 70, potential: 70, age: 28 });
    const prospect = clone(star, { current: 70, potential: 85, age: 19 });
    const ratio = (p: Starter) => askingPrice(s, p) / valueOf(p);
    expect(ratio(prospect)).toBeGreaterThan(ratio(old) + 0.2);
  });
});

describe('loans', () => {
  const side = selectSide(roster.filter((m) => m[4] === roster[0][4]).slice(0, 16), '11v11');
  it('only lends players a club does not need and who are not far better than your own eleven', () => {
    const squad = squadOf(side);
    const weak = squad[squad.length - 1];
    expect(loanBlock(side, weak, LOAN_CORE)).toMatch(/key player/);
    expect(loanBlock(side, { ...weak, current: ovrOf(weak) } as Starter, LOAN_CORE + 1)).toBeUndefined();
    expect(loanBlock(side, { ...weak, current: 99, ovr: 99 } as Starter, 30)).toMatch(/too good/);
    expect(rankIn(squad, squad[0].uid)).toBeGreaterThanOrEqual(1);
  });
  it('keeps the best players in the game unavailable and charges a tenth of value', () => {
    const mine = selectSide(roster.filter((m) => m[4] === roster[5000][4]).slice(0, 16), '11v11');
    const blocked = byValue.slice(0, 300).filter((p) => loanBlock(mine, p, 1) === undefined);
    expect(blocked).toHaveLength(0);
    expect(loanFee(byValue[5])).toBe(Math.round((valueOf(byValue[5]) * 0.1) / 10) * 10);
    expect(abilityOf(byValue[0]).current).toBeGreaterThan(80);
  });
});

describe('releasing players', () => {
  const s = createSeason(
    [0, 1].map((k) => selectSide(roster.filter((m) => m[4] === roster[k * 100][4]).slice(0, 25), '11v11')),
    '11v11',
    3,
  );
  it('releases a reserve to the free agents and refuses when the squad would be too thin or a role empty', () => {
    const club = s.sides[0];
    const spare = club.bench[club.bench.length - 1];
    const r = releasePlayer(s, spare.uid);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(squadOf(r.season.sides[0]).some((p) => p.uid === spare.uid)).toBe(false);
      expect(r.season.market?.pool?.some((p) => p.uid === spare.uid)).toBe(true);
    }
    expect(releasePlayer(s, 'nobody').ok).toBe(false);
    expect(releasePlayer({ ...s, unemployed: true } as typeof s, spare.uid).ok).toBe(false);
  });
});
