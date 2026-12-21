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
 * The manager's inbox: a news feed about the managed club, derived from the season.
 *
 * Idea: nothing is stored. Each message is rebuilt from the match log, the squad condition and
 * the deal list, in the order things happened, so the inbox can never contradict the season and
 * old saves get one for free. Read next: {@link inbox}.
 */

import { applyReport, conditionOf, type ConditionBook } from './condition';
import { schedule } from './fixtures';
import { marketOf, parseHire, squadOf } from './market';
import { standings, type Season } from './league';

export type MessageKind = 'result' | 'injury' | 'suspension' | 'deal' | 'staff' | 'season';

export interface Message {
  /** Fixtures played when it arrived; 0 is before the first match. */
  round: number;
  kind: MessageKind;
  text: string;
}

/** Messages about the managed club (club 0), newest first. */
export function inbox(s: Season): Message[] {
  const club = s.sides[0];
  const names = new Map(s.sides.flatMap((x) => squadOf(x)).map((p) => [p.uid, p.name]));
  const mine = new Set(squadOf(club).map((p) => p.uid));
  const out: Message[] = [];
  const deals = marketOf(s).deals;
  const dealsAt = (round: number) => deals.filter((d) => d.round === round);
  const say = (round: number) => {
    for (const d of dealsAt(round)) {
      if (d.kind === 'staff') {
        if (d.to === club.id) out.push({ round, kind: 'staff', text: 'Your ' + d.uid + ' department has been upgraded for ' + d.fee + 'k.' });
      } else if (d.kind === 'hire') {
        const h = parseHire(d.uid);
        if (d.to === club.id && h)
          out.push({ round, kind: 'staff', text: 'Hired ' + h.head.name + ' as ' + h.role + ' head (ability ' + h.head.ability + ') for ' + d.fee + 'k.' });
      } else if (d.kind === 'scout') {
        if (d.to === club.id) out.push({ round, kind: 'staff', text: 'Your scout is watching ' + (names.get(d.uid) ?? 'a player') + '.' });
      } else if (d.kind === 'free') {
        if (d.to === club.id)
          out.push({ round, kind: 'deal', text: 'Signed free agent ' + (d.uid ? (names.get(d.uid) ?? 'a player') : 'a player') + ' for ' + d.fee + 'k.' });
      } else if (d.kind === 'renewal') {
        if (d.to === club.id) out.push({ round, kind: 'deal', text: 'Renewed ' + (names.get(d.uid) ?? 'a player') + ' for ' + d.fee + 'k.' });
      } else if (d.to === club.id || d.from === club.id) {
        const other = s.sides.find((x) => x.id === (d.to === club.id ? d.from : d.to))?.name ?? 'another club';
        const verb = d.kind === 'loan' ? (d.to === club.id ? 'Loaned in ' : 'Loaned out ') : d.to === club.id ? 'Signed ' : 'Sold ';
        out.push({
          round,
          kind: 'deal',
          text: verb + (names.get(d.uid) ?? 'a player') + (d.to === club.id ? ' from ' : ' to ') + other + ' for ' + d.fee + 'k.',
        });
      }
    }
  };
  say(0);
  let book: ConditionBook = s.start ?? {};
  s.log.forEach((r, i) => {
    const pair: readonly number[] = schedule[r.index];
    const at = pair.indexOf(0);
    if (at >= 0) {
      const opponent = s.sides[pair[1 - at]].name;
      const [gf, ga] = [r.score[at], r.score[1 - at]];
      const home = at === 0;
      out.push({
        round: i + 1,
        kind: 'result',
        text:
          (gf > ga ? 'Won ' : gf === ga ? 'Drew ' : 'Lost ') +
          gf +
          '-' +
          ga +
          (home ? ' at home to ' : ' away at ') +
          opponent +
          (r.mode === 'play' ? '.' : ' (' + r.mode + ').'),
      });
    }
    const next = applyReport(book, r.reports ?? [], r.seed);
    for (const uid of mine) {
      const [before, after] = [conditionOf(book, uid), conditionOf(next, uid)];
      if (after.injured > before.injured) out.push({ round: i + 1, kind: 'injury', text: names.get(uid) + ' is injured for ' + after.injured + ' matches.' });
      if (after.banned > before.banned) out.push({ round: i + 1, kind: 'suspension', text: names.get(uid) + ' is suspended for the next match.' });
    }
    book = next;
    say(i + 1);
  });
  if (s.log.length === schedule.length) {
    const first = standings(s)[0];
    out.push({
      round: s.log.length,
      kind: 'season',
      text: first.i === 0 ? 'You are champions of season ' + s.year + '!' : first.name + ' won season ' + s.year + '.',
    });
  }
  // Stable sort keeps same-round order: newest round first, later events above earlier ones within it.
  return out
    .map((m, i) => ({ m, i }))
    .sort((a, b) => b.m.round - a.m.round || b.i - a.i)
    .map((x) => x.m);
}
