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
 * The card shown when you tap a club in the league table: its last line-up, recent results, signings
 * and sales, and top scorers. Everything is derived from the results log and the deal list; nothing
 * about the club's finances is exposed.
 */

import { scheduleOf } from './fixtures';
import { standings, type Season } from './league';
import { marketOf, ovrOf, squadOf } from './market';

/** One player on a team card. */
export interface CardPlayer {
  name: string;
  role: string;
  ovr: number;
  minutes?: number;
  yellow?: boolean;
  red?: boolean;
}

/** A signing or sale on a team card. */
export interface CardDeal {
  name: string;
  other: string;
  kind: 'transfer' | 'loan' | 'free';
}

/** What the team card shows for one club. */
export interface TeamCard {
  name: string;
  position: number;
  played: number;
  points: number;
  gd: number;
  form: ('W' | 'D' | 'L')[];
  /** Last five results, newest last. */
  results: { opponent: string; home: boolean; score: [number, number]; result: 'W' | 'D' | 'L' }[];
  /** The players who played most in the latest match, up to eleven. */
  lineup: CardPlayer[];
  lastOpponent: string | null;
  signings: CardDeal[];
  sales: CardDeal[];
  scorers: { name: string; goals: number }[];
}

/** Build the card for club `i` (an index into `s.sides`). */
export function teamCard(s: Season, i: number): TeamCard {
  const side = s.sides[i];
  const schedule = scheduleOf(s);
  const table = standings(s);
  const row = table.find((t) => t.i === i)!;
  const played = s.log.filter((r) => schedule[r.index].includes(i));
  const results = played.slice(-5).map((r) => {
    const at = schedule[r.index].indexOf(i);
    const a = r.score[at];
    const b = r.score[1 - at];
    return {
      opponent: s.sides[schedule[r.index][1 - at]].name,
      home: at === 0,
      score: [r.score[0], r.score[1]] as [number, number],
      result: (a > b ? 'W' : a === b ? 'D' : 'L') as 'W' | 'D' | 'L',
    };
  });
  const squad = squadOf(side);
  const byUid = new Map(squad.map((p) => [p.uid, p]));
  const last = played[played.length - 1];
  const lineup: CardPlayer[] = last
    ? (last.reports ?? [])
        .filter((r) => r.minutes > 0 && byUid.has(r.uid))
        .sort((a, b) => b.minutes - a.minutes)
        .slice(0, 11)
        .map((r) => {
          const p = byUid.get(r.uid)!;
          return { name: p.name, role: p.role, ovr: ovrOf(p), minutes: r.minutes, yellow: r.yellow > 0, red: r.red };
        })
    : [];
  const names = new Map<string, string>();
  for (const x of s.sides) for (const p of squadOf(x)) names.set(p.uid, p.name);
  for (const p of marketOf(s).pool ?? []) names.set(p.uid, p.name);
  const clubName = (id: string) => s.sides.find((x) => x.id === id)?.name ?? 'Free agent';
  const deals = marketOf(s).deals.filter((d) => d.kind === 'transfer' || d.kind === 'loan' || d.kind === 'free');
  const card = (d: (typeof deals)[number], other: string): CardDeal => ({ name: names.get(d.uid) ?? 'A player', other, kind: d.kind as CardDeal['kind'] });
  const signings = deals.filter((d) => d.to === side.id).map((d) => card(d, d.kind === 'free' ? 'free agent' : clubName(d.from)));
  const sales = deals.filter((d) => d.from === side.id && d.kind !== 'free').map((d) => card(d, clubName(d.to)));
  const goals = new Map<string, number>();
  for (const r of s.log) {
    const at = schedule[r.index].indexOf(i);
    if (at < 0) continue;
    for (const g of r.goals) if (g.team === at && !g.ownGoal) goals.set(g.name, (goals.get(g.name) ?? 0) + 1);
  }
  const scorers = [...goals]
    .map(([name, n]) => ({ name, goals: n }))
    .sort((a, b) => b.goals - a.goals)
    .slice(0, 3);
  return {
    name: side.name,
    position: table.findIndex((t) => t.i === i) + 1,
    played: row.p,
    points: row.pts,
    gd: row.gf - row.ga,
    form: results.map((r) => r.result),
    results,
    lineup,
    lastOpponent: results.length ? results[results.length - 1].opponent : null,
    signings,
    sales,
    scorers,
  };
}
