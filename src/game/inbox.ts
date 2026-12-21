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

import { watchLength } from './scouting';
import { careerDivision } from './careerPyramid';
import { applyReport, conditionOf, hash, type ConditionBook } from './condition';
import { scheduleOf } from './fixtures';
import { marketOf, ovrOf, parseHire, squadOf } from './market';
import { ordinal, standings, type Season } from './league';
import { confidenceNow, goalStatus, goalsOf, verdictOf } from './board';

export type MessageKind = 'result' | 'injury' | 'suspension' | 'deal' | 'staff' | 'season' | 'board' | 'rumour';

export interface Message {
  /** Fixtures played when it arrived; 0 is before the first match. */
  round: number;
  kind: MessageKind;
  text: string;
}

/**
 * A transfer rumour that reaches the managed club after this many fixtures, or nothing. It is a
 * pure function of the season seed, so the same rumour appears every time the inbox is rebuilt.
 * Half the rumours say a rival is watching one of your best players; the rest name a player at a
 * rival club who may be available.
 */
export function rumourAt(s: Season, round: number): string | undefined {
  if (s.sides.length < 2 || (hash(s.seed, s.year, round, 'rumour') >>> 0) % 100 >= 14) return undefined;
  const pick = hash(s.seed, s.year, round, 'rumour-pick') >>> 0;
  const rival = s.sides[1 + (pick % (s.sides.length - 1))];
  if (pick % 2 === 0) {
    const mine = [...squadOf(s.sides[0])].sort((a, b) => ovrOf(b) - ovrOf(a) || a.uid.localeCompare(b.uid)).slice(0, 8);
    if (!mine.length) return undefined;
    return 'Rumour: ' + rival.name + ' are said to be monitoring ' + mine[(pick >>> 3) % mine.length].name + '.';
  }
  const theirs = [...squadOf(rival)].sort((a, b) => ovrOf(b) - ovrOf(a) || a.uid.localeCompare(b.uid)).slice(0, 8);
  if (!theirs.length) return undefined;
  return 'Rumour: ' + theirs[(pick >>> 3) % theirs.length].name + ' of ' + rival.name + ' could be available for the right offer.';
}

/** Messages about the managed club (club 0), newest first. */
export function inbox(s: Season): Message[] {
  const club = s.sides[0];
  const schedule = scheduleOf(s);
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
      } else if (d.kind === 'advert') {
        if (d.to === club.id) out.push({ round, kind: 'staff', text: 'You advertised the ' + d.uid + ' job. Applicants will arrive over the next matchdays.' });
      } else if (d.kind === 'sack') {
        if (d.to === club.id)
          out.push({ round, kind: 'staff', text: 'You sacked your ' + d.uid + ' head and paid ' + d.fee + 'k. An interim head has taken over.' });
      } else if (d.kind === 'scout') {
        if (d.to === club.id) {
          const length = watchLength(s, d);
          out.push({
            round,
            kind: 'staff',
            text: 'Your scout is watching ' + (names.get(d.uid) ?? 'a player') + ' for ' + length + (length === 1 ? ' matchday.' : ' matchdays.'),
          });
        }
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
  let book: ConditionBook = Object.fromEntries(Object.entries(s.start ?? {}).filter(([uid]) => mine.has(uid)));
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
    const next = applyReport(
      book,
      (r.reports ?? []).filter((p) => mine.has(p.uid)),
      r.seed,
    );
    for (const uid of mine) {
      const [before, after] = [conditionOf(book, uid), conditionOf(next, uid)];
      if (after.injured > before.injured) out.push({ round: i + 1, kind: 'injury', text: names.get(uid) + ' is injured for ' + after.injured + ' matches.' });
      if (after.banned > before.banned) out.push({ round: i + 1, kind: 'suspension', text: names.get(uid) + ' is suspended for the next match.' });
    }
    book = next;
    say(i + 1);
    const rumour = at >= 0 ? rumourAt(s, i + 1) : undefined;
    if (rumour) out.push({ round: i + 1, kind: 'rumour', text: rumour });
  });
  if (s.log.length === schedule.length) {
    const first = standings(s)[0];
    out.push({
      round: s.log.length,
      kind: 'season',
      text: first.i === 0 ? 'You are champions of season ' + s.year + '!' : first.name + ' won season ' + s.year + '.',
    });
  }
  if (!s.unemployed) {
    if (s.log.length === 0) {
      if (s.pyramid && s.lastTier !== undefined && s.pyramid.activeTier !== s.lastTier) {
        const direction = s.pyramid.activeTier < s.lastTier ? 'Promoted' : 'Relegated';
        out.push({ round: 0, kind: 'season', text: direction + ' to ' + careerDivision(s) + ' for season ' + s.year + '.' });
      }
      const g = goalsOf(s);
      out.push({
        round: 0,
        kind: 'board',
        text: 'The board expects a top-' + g.place + ' finish and at least ' + g.wins + ' win' + (g.wins === 1 ? '' : 's') + ' this season.',
      });
    }
    const halfway = schedule.length / 2;
    if (s.log.length >= halfway) {
      const half = { ...s, log: s.log.slice(0, halfway) };
      const c = confidenceNow(half);
      const st = goalStatus(half);
      out.push({
        round: halfway,
        kind: 'board',
        text:
          'Mid-season review: board confidence is ' + c + '%. You are ' + ordinal(st.place) + ' with ' + st.wins + ' win' + (st.wins === 1 ? '' : 's') + '.',
      });
    }
    const v = verdictOf(s);
    if (v) {
      const text = {
        delighted: 'The board is delighted with the season.',
        satisfied: 'The board is satisfied with the season.',
        worried: 'The board is worried about the season and expects improvement.',
        warning: 'The board gives you a final warning: another poor season and you will be sacked.',
        sacked: 'The board has sacked you.',
      }[v.verdict];
      out.push({ round: schedule.length, kind: 'board', text: text + ' (confidence ' + v.confidence + '%)' });
    }
  }
  // Stable sort keeps same-round order: newest round first, later events above earlier ones within it.
  return out
    .map((m, i) => ({ m, i }))
    .sort((a, b) => b.m.round - a.m.round || b.i - a.i)
    .map((x) => x.m);
}
