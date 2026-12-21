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
 * Transfers, loans, club finances and staff for the club season.
 *
 * Idea: money and staff are never stored as running totals. The season keeps the starting
 * budgets and staff plus a list of {@link Deal}s; a club's balance and staff levels are derived
 * from those and the match log, exactly as squad condition is derived in `condition.ts`. A
 * balance can therefore never disagree with the history that produced it, and a restored backup
 * is checked simply by replaying it.
 *
 * Prices are in thousands of pounds-equivalent game money ("k"). Numbers are tuned so a club's
 * match-day income roughly covers its wages, leaving the starting budget for deals.
 *
 * Everything is deterministic: asking prices come from a hash of the season seed and player,
 * never from `Math.random`. Read next: {@link bid}, {@link balance}, {@link upgradeStaff}.
 */

import type { ClubSide, Starter } from '../sim/clubs';
import { hash } from './condition';
import { abilityOf, currentAbility, initializeAbility, validAbility } from './playerAbility';
import { elapsedMatchdays, scheduleOf } from './fixtures';
import type { Season } from './league';
import type { Training } from './training';

/** Transfers and loans a club may complete in one season. */
export const MAX_DEALS = 4;
/** A club must keep at least this many players. */
export const MIN_SQUAD = 14;
/** Every club may register at most forty players. */
export const MAX_SQUAD_SIZE = 40;
/** Safety bound covering the bundled roster and generated free agents. */
const MAX_FREE_AGENTS = 25_000;
/** Highest staff level. */
export const MAX_STAFF_LEVEL = 5;

/** Departments the club can improve: two staff, the youth academy and the stadium. */
export type StaffRole = 'physio' | 'coach' | 'academy' | 'stadium' | 'scout' | 'assistant' | 'training';
export const STAFF_ROLES: readonly StaffRole[] = ['physio', 'coach', 'academy', 'stadium', 'scout', 'assistant', 'training'];
/** Display names for {@link STAFF_ROLES}. */
export const STAFF_LABELS: Record<StaffRole, string> = {
  physio: 'Physio',
  coach: 'Fitness coach',
  academy: 'Youth academy',
  stadium: 'Stadium',
  scout: 'Scouting network',
  assistant: 'Assistant manager',
  training: 'Training facilities',
};
/** Starting level of every department. */
export const START_STAFF: Readonly<Staff> = { physio: 1, coach: 1, academy: 1, stadium: 1, scout: 1, assistant: 1, training: 1 };
/** Levels by department, 0 (none) to {@link MAX_STAFF_LEVEL}. */
export type Staff = Record<StaffRole, number>;

/** One signed deal. `staff` deals use `uid` for the role name and `to` for the club; `from` is the same club. */
export interface Deal {
  kind: 'transfer' | 'loan' | 'staff' | 'renewal' | 'free' | 'hire' | 'scout' | 'advert' | 'sack' | 'borrow' | 'repay' | 'ground' | 'sellon';
  uid: string;
  from: string;
  to: string;
  /** Game money in k paid by `to`, received by `from` (for staff, spent by the club). */
  fee: number;
  /** Fixtures already played when the deal was struck. */
  round: number;
  /** Matchdays promised at the start of a scouting assignment. Absent in older saves. */
  watchLength?: number;
  /** The stand a stadium extension was built in. Absent in older saves (counted as the main stand). */
  section?: StandSection;
  /** A transfer paid in this many parts: one now and the rest every {@link INSTALMENT_GAP} fixtures. Absent means paid at once. */
  plan?: number;
  /** Part of the fee in k that is paid only once the player has made {@link ADDON_GAMES} appearances for the buyer. */
  addon?: number;
}

/** Appearances that trigger an add-on payment. */
export const ADDON_GAMES = 10;
/** Share of a fee that can be made an add-on. */
export const ADDON_SHARE = 0.2;

/** Fixtures (as log positions) after the deal in which the player played, oldest first. */
export function appearancesSince(s: Season, d: Deal): number[] {
  return s.log.flatMap((r, i) => (i >= d.round && r.reports?.some((e) => e.uid === d.uid && e.minutes > 0) ? [i] : []));
}

/** Part of a deal's fee paid by now: instalments, and the add-on once the games are played. */
export function paidNow(s: Season, d: Deal): number {
  if (d.plan) return paidOf(d, s.log.length);
  if (!d.addon) return d.fee;
  return d.fee - d.addon + (appearancesSince(s, d).length >= ADDON_GAMES ? d.addon : 0);
}

/** League fixtures between two instalments. */
export const INSTALMENT_GAP = 6;
/** Instalment plans a transfer may use. */
export const MAX_INSTALMENTS = 3;

/** The parts of a deal's fee and the fixtures-played count at which each falls due. */
export function paymentsOf(d: Deal): { round: number; amount: number }[] {
  const n = d.plan && d.plan > 1 ? d.plan : 1;
  const each = Math.floor(d.fee / n);
  return Array.from({ length: n }, (_, k) => ({ round: d.round + k * INSTALMENT_GAP, amount: k === 0 ? d.fee - each * (n - 1) : each }));
}

/** Part of a deal's fee that has fallen due once `played` league fixtures are done. */
export const paidOf = (d: Deal, played: number): number => paymentsOf(d).reduce((a, p) => a + (p.round <= played ? p.amount : 0), 0);

/** The four stands of the stadium; each takes extensions of its own. */
export const STAND_SECTIONS = ['main', 'north', 'south', 'east'] as const;
export type StandSection = (typeof STAND_SECTIONS)[number];
/** Extensions one stand can take. */
export const MAX_STAND_LEVEL = 3;
/** Seats of an unbuilt stand and the seats one extension adds. */
export const STAND_SEATS = 5000;
export const EXTENSION_SEATS = 3000;
/** Ticket income in k per fixture that one extension adds. */
export const EXTENSION_INCOME = 80;

/** Deal kinds where the club only spends money and nobody else is paid. */
const SPENDING: Deal['kind'][] = ['staff', 'renewal', 'free', 'hire', 'scout', 'advert', 'sack', 'repay', 'ground', 'sellon'];
/** Deal kinds that are not transfers: money with the bank only. */
const BANKING: Deal['kind'][] = ['borrow', 'repay'];

/** Starting position of a season's money and staff, by club id. */
/** A department head hired by name: ability 1 to 20 sets the department level. */
export interface Head {
  name: string;
  ability: number;
}

/** The department level a head of this ability gives: 1 to 5. */
export const levelOfAbility = (ability: number): number => Math.max(1, Math.min(MAX_STAFF_LEVEL, Math.ceil(ability / 4)));

/** A hire deal's uid is `role|ability|name`; this reads it back, or returns undefined when it is malformed. */
export function parseHire(uid: string): { role: StaffRole; head: Head } | undefined {
  const [role, ability, ...name] = uid.split('|');
  const n = Number(ability);
  const text = name.join('|');
  if (!(STAFF_ROLES as readonly string[]).includes(role) || !Number.isInteger(n) || n < 1 || n > 20 || !/^[\p{L}' .-]{1,40}$/u.test(text)) return undefined;
  return { role: role as StaffRole, head: { name: text, ability: n } };
}

export interface Market {
  budgets: Record<string, number>;
  staff: Record<string, Staff>;
  deals: Deal[];
  /** The named heads of the managed club's people departments, kept across summers (see `staffing.ts`). */
  heads?: Partial<Record<StaffRole, Head>>;
  /** Extensions built in each stand of the managed club's stadium, kept across summers. */
  stands?: Partial<Record<StandSection, number>>;
  /** Facilities built on the managed club's grounds in earlier seasons. */
  grounds?: Ground[];
  /** What the managed club owed the bank when this season began, in k (see `finance.ts`). */
  debt?: number;
  /** Players the manager is watching, as uids (see `scouting.ts`). */
  shortlist?: string[];
  /** Legacy scouting setting; new saves store it on Season. */
  scoutMode?: 'normal' | 'fast' | 'complete';
  /** The managed club's training plan (see `training.ts`). */
  training?: Training;
  /** Free agents from expired contracts and squad-limit releases across the league. */
  pool?: Starter[];
}

/** Current ability under the existing overall-rating API. */
export const ovrOf = currentAbility;

/** Market value in k, calibrated around 5m at 65 CA, 50m at 80 CA and 200m or more for the best players at 90 CA. */
export function valueOf(p: Starter): number {
  const a = abilityOf(p);
  // Elite values still rise steeply, but the rate eases above 80 to stay within realistic game prices.
  const base = 5000 * Math.exp((Math.min(15, a.current - 65) * Math.log(10)) / 15 + (Math.max(0, a.current - 80) * Math.log(4.3)) / 10);
  const age =
    a.age < 20
      ? 0.72 + (a.age - 16) * 0.07
      : a.age <= 27
        ? 1
        : a.age <= 30
          ? 1 - (a.age - 27) * 0.12
          : a.age <= 34
            ? 0.64 - (a.age - 30) * 0.09
            : Math.max(0.08, 0.28 - (a.age - 34) * 0.04);
  const potential = 1 + Math.max(0, a.potential - a.current) * (a.age < 23 ? 0.015 : a.age <= 27 ? 0.008 : 0);
  const position = { GK: 0.8, DEF: 0.95, MID: 1, FWD: 1.1 }[p.role];
  const tier = [1, 0.65, 0.42, 0.28, 0.18][(p.leagueTier ?? 1) - 1] ?? 1;
  return Math.max(1, Math.round(base * age * potential * position * tier));
}
/** Seasons left on a player's contract. Players without a stored value get a repeatable 1 to 4. */
export const yearsLeft = (p: Starter): number => p.years ?? 1 + (hash(0, p.uid, 'years') % 4);

/**
 * Weekly wage in k: a small fraction of value, scaled by the contract. Security costs money, so a
 * player on a five-year deal earns about 21% more than one in his last year (0.95 to 1.15 of the base).
 */
export const wageOf = (p: Starter): number => {
  const v = valueOf(p);
  // A fortune in value does not pay a fortune a week: past 40m the wage grows slowly, so a 240m star earns about 350k a week.
  const base = v <= 40000 ? v / 400 : 100 + (v - 40000) / 800;
  return Math.max(0.1, Math.round(base * (0.9 + 0.05 * yearsLeft(p)) * 10) / 10);
};
/** Weekly cost in k of a staff member of this level. */
export const staffWage = (level: number): number => level * 40;
/** Fee in k to raise a department to `level`. */
export const upgradeCost = (level: number): number => level * level * 300;

/** How many players of each role a club's starting eleven needs. */
export function roleNeeds(side: ClubSide): Record<Starter['role'], number> {
  const need = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const p of side.starters) need[p.role]++;
  return need;
}

/** Everyone a club has, starters first. */
export const squadOf = (side: ClubSide): Starter[] => [...side.starters, ...side.bench];

/** Starting budget in k, scaled to the club's division and the value of its registered squad. */
export function startingBudget(side: ClubSide): number {
  const tier = Math.max(1, Math.min(5, side.leagueTier ?? 1));
  const share = [0.25, 0.22, 0.2, 0.18, 0.15][tier - 1];
  const floor = [1000, 500, 300, 150, 100][tier - 1];
  return Math.max(floor, Math.round(squadOf(side).reduce((sum, p) => sum + valueOf(p), 0) * share));
}

/** A fresh market for the season's clubs. */
export function createMarket(sides: ClubSide[]): Market {
  const budgets: Record<string, number> = {},
    staff: Record<string, Staff> = {};
  for (const side of sides) {
    budgets[side.id] = startingBudget(side);
    staff[side.id] = { ...START_STAFF };
  }
  return { budgets, staff, deals: [] };
}

/** The season's market, creating the default one for saves from before the market existed. */
export function marketOf(s: Season): Market {
  return s.market ?? createMarket(s.sides);
}

/** Matchdays a stadium extension takes to build; it earns nothing until it is finished. */
export const BUILD_MATCHDAYS = 4;

/** Matchdays left before the club's stadium extension opens, or 0 when none is under way. */
export function stadiumWork(s: Season, clubId: string): number {
  const m = marketOf(s);
  let left = 0;
  for (const d of m.deals)
    if (d.kind === 'staff' && d.uid === 'stadium' && d.to === clubId) left = Math.max(left, BUILD_MATCHDAYS - elapsedMatchdays(s, d.round));
  return Math.max(0, left);
}

/** Extensions in each stand of the managed club now: earlier summers plus every extension built this season. */
export function standsOf(s: Season, clubId: string, settled = false): Record<StandSection, number> {
  const m = marketOf(s);
  const out = { main: 0, north: 0, south: 0, east: 0, ...(clubId === s.sides[0].id ? m.stands : undefined) };
  for (const d of m.deals) {
    if (d.kind !== 'staff' || d.uid !== 'stadium' || d.to !== clubId) continue;
    if (!settled && elapsedMatchdays(s, d.round) < BUILD_MATCHDAYS) continue;
    out[d.section ?? 'main'] += 1;
  }
  return out;
}

/** Seats in the stadium for these stands. */
export const seatsOf = (stands: Record<StandSection, number>): number => STAND_SECTIONS.reduce((sum, k) => sum + STAND_SEATS + EXTENSION_SEATS * stands[k], 0);

/**
 * Staff of a club now: the starting staff plus every upgrade bought this season. A stadium
 * extension only counts once it is built; `settled` counts it anyway (used at the end of the season, when it is done).
 */
export function staffOf(s: Season, clubId: string, settled = false): Staff {
  const m = marketOf(s);
  const staff = { ...START_STAFF, ...m.staff[clubId] };
  for (const d of m.deals) {
    if (d.kind === 'sack' && d.to === clubId) {
      if ((STAFF_ROLES as readonly string[]).includes(d.uid)) staff[d.uid as StaffRole] = 1;
      continue;
    }
    if (d.kind === 'hire' && d.to === clubId) {
      const h = parseHire(d.uid);
      if (h) staff[h.role] = Math.max(staff[h.role], levelOfAbility(h.head.ability));
      continue;
    }
    if (d.kind !== 'staff' || d.to !== clubId) continue;
    if (d.uid === 'stadium' && !settled && elapsedMatchdays(s, d.round) < BUILD_MATCHDAYS) continue;
    staff[d.uid as StaffRole] = Math.min(MAX_STAFF_LEVEL, staff[d.uid as StaffRole] + 1);
  }
  // Training pitches lift the managed club's training by one level each (two at most); this is not kept in the saved level.
  if (!settled && clubId === s.sides[0].id) {
    const pitches = groundsOf(s).filter((g) => g.kind === 'pitch').length;
    staff.training = Math.min(MAX_STAFF_LEVEL, staff.training + Math.min(2, pitches));
  }
  return staff;
}

/** Weekly wage bill in k: players plus staff. */
export function wageBill(side: ClubSide, staff: Staff): number {
  return squadOf(side).reduce((sum, p) => sum + wageOf(p), 0) + STAFF_ROLES.reduce((sum, r) => sum + staffWage(staff[r]), 0);
}

/**
 * Money a club gains or loses from one played fixture: gate and sponsors roughly cover the wage
 * bill, a win adds a bonus and a draw half of it.
 */
export function fixtureNet(side: ClubSide, staff: Staff, goalsFor: number, goalsAgainst: number): number {
  const bill = wageBill(side, staff);
  const bonus = goalsFor > goalsAgainst ? 150 : goalsFor === goalsAgainst ? 60 : 0;
  // A bigger stadium sells more tickets: 80k a fixture for every level above the first.
  return Math.round(bill * 0.05 + bonus + (staff.stadium - 1) * 80);
}

/** Budget now: starting budget, fixture results and every deal, in k. */
export function balance(s: Season, clubId: string): number {
  const m = marketOf(s);
  const idx = s.sides.findIndex((x) => x.id === clubId);
  if (idx < 0) throw Error('Unknown club');
  let total = m.budgets[clubId] ?? 0;
  const schedule = scheduleOf(s);
  for (const r of s.log) {
    const pair: readonly number[] = schedule[r.index];
    const at = pair.indexOf(idx);
    if (at < 0) continue;
    // Money is stored when a fixture is played, so later signings never rewrite earlier weeks.
    total += r.money?.[at] ?? fixtureNet(s.sides[idx], staffOf(s, clubId), r.score[at], r.score[1 - at]);
  }
  if (clubId === s.sides[0].id) total += groundsIncome(s).reduce((a, e) => a + e.amount, 0);
  for (const d of m.deals) {
    if (d.kind === 'borrow') {
      if (d.to === clubId) total += d.fee;
    } else if (SPENDING.includes(d.kind)) {
      if (d.to === clubId) total -= d.fee;
    } else {
      const paid = paidNow(s, d);
      if (d.to === clubId) total -= paid;
      if (d.from === clubId) total += paid;
    }
  }
  return total;
}

/** Things that can be built on the club's grounds, with cost and income per fixture in k. */
export const FACILITIES = {
  shop: { name: 'Club shop', cost: 8000, income: 40 },
  cafe: { name: 'Fan cafe', cost: 4000, income: 20 },
  carpark: { name: 'Car park', cost: 3000, income: 15 },
  hotel: { name: 'Hotel', cost: 15000, income: 90 },
  museum: { name: 'Museum', cost: 6000, income: 30 },
  pitch: { name: 'Training pitch', cost: 10000, income: 0 },
} as const;
export type FacilityKind = keyof typeof FACILITIES;
/** The grounds are a grid of plots, GROUND_COLS wide. */
export const GROUND_COLS = 4;
export const GROUND_PLOTS = 12;

/** A built facility on a plot of the grounds. */
export interface Ground {
  plot: number;
  kind: FacilityKind;
}

/** Parse a ground deal's uid, `kind@plot`, or return undefined when malformed. */
export function parseGround(uid: string): Ground | undefined {
  const [kind, plot] = uid.split('@');
  const n = Number(plot);
  return kind in FACILITIES && Number.isInteger(n) && n >= 0 && n < GROUND_PLOTS ? { plot: n, kind: kind as FacilityKind } : undefined;
}

/** The facilities the managed club has: those kept from earlier seasons plus this season's builds. */
export function groundsOf(s: Season): Ground[] {
  const m = marketOf(s);
  const out = new Map<number, Ground>((m.grounds ?? []).map((g) => [g.plot, g]));
  for (const d of m.deals) {
    const g = d.kind === 'ground' && d.to === s.sides[0].id ? parseGround(d.uid) : undefined;
    if (g) out.set(g.plot, g);
  }
  return [...out.values()].sort((a, b) => a.plot - b.plot);
}

/** Income in k from the grounds for the managed club: each facility pays per fixture played since it opened (built facilities from earlier seasons pay from the start). */
export function groundsIncome(s: Season): { round: number; amount: number; label: string }[] {
  const m = marketOf(s);
  const schedule = scheduleOf(s);
  const played = s.log.map((r, i) => ({ r, i })).filter(({ r }) => schedule[r.index].includes(0));
  const entries: { round: number; amount: number; label: string }[] = [];
  const kept = m.grounds ?? [];
  for (const { i } of played) {
    const base = kept.reduce((a, g) => a + FACILITIES[g.kind].income, 0);
    const added = m.deals
      .filter((d) => d.kind === 'ground' && d.to === s.sides[0].id && d.round <= i)
      .reduce((a, d) => a + FACILITIES[parseGround(d.uid)?.kind ?? 'carpark'].income, 0);
    if (base + added > 0) entries.push({ round: i + 1, amount: base + added, label: 'Grounds income' });
  }
  return entries;
}

/** Interest added to the bank debt every summer. */
export const BANK_INTEREST = 0.08;

/** What the managed club owes the bank, in k (see `finance.ts`). */
export function debtOf(s: Season): number {
  const m = marketOf(s);
  const club = s.sides[0].id;
  let debt = m.debt ?? 0;
  for (const d of m.deals) {
    if (d.kind === 'borrow' && d.to === club) debt += d.fee;
    if (d.kind === 'repay' && d.to === club) debt -= d.fee;
  }
  return Math.max(0, Math.round(debt));
}

/** Debt carried into next season, with interest added. */
export const debtAfterSummer = (s: Season): number => Math.round(debtOf(s) * (1 + BANK_INTEREST));

/** Deals a club has completed this season, staff upgrades excluded. */
export const dealsDone = (s: Season, clubId: string): number =>
  marketOf(s).deals.filter((d) => !SPENDING.includes(d.kind) && !BANKING.includes(d.kind) && (d.to === clubId || d.from === clubId)).length;

/**
 * Asking price in k for a transfer: value plus a repeatable 5% to 30% premium per player. Clubs
 * know what they have: a star (75 or more) costs 2.5% more for every point above 75, and a young player
 * with room to grow costs 2% more for every point of potential above his rating, up to 40% extra.
 */
export function askingPrice(s: Season, p: Starter): number {
  const a = abilityOf(p);
  const premium = 1.05 + (0.25 * (hash(s.seed, p.uid, 'ask') % 100)) / 100;
  const star = Math.max(0, a.current - 75) * 0.025;
  const growth = a.age < 24 ? Math.min(0.4, Math.max(0, a.potential - a.current) * 0.02) : 0;
  return Math.round((valueOf(p) * (premium + star + growth)) / 10) * 10;
}
/**
 * The lowest fee in k a club will really take: 90% to 97% of the asking price, repeatable per player.
 * Offers between this and the asking price are accepted; offers a little below it get a counter-offer at
 * this price; offers more than 10% below it are rejected outright.
 */
export function reservePrice(s: Season, p: Starter): number {
  const share = 0.9 + (hash(s.seed, p.uid, 'reserve') % 8) / 100;
  return Math.round((askingPrice(s, p) * share) / 10) * 10;
}

/** What a club says to an offer in k: accepted, a counter at its lowest price, or a refusal. */
export function answerOffer(s: Season, p: Starter, offer: number): { answer: 'accept' } | { answer: 'counter'; price: number } | { answer: 'reject' } {
  const reserve = reservePrice(s, p);
  if (offer >= reserve) return { answer: 'accept' };
  if (offer >= reserve * 0.9) return { answer: 'counter', price: reserve };
  return { answer: 'reject' };
}

/** Loan fee in k: 10% of value for the rest of the season. */
export const loanFee = (p: Starter): number => Math.round((valueOf(p) * 0.1) / 10) * 10;

/** Average rating of a club's starting eleven. */
const xiAverage = (side: ClubSide): number => side.starters.reduce((sum, p) => sum + ovrOf(p), 0) / Math.max(1, side.starters.length);

/** Players one club's first team relies on, who are never lent out. */
export const LOAN_CORE = 14;

/**
 * Why a player cannot be borrowed, or undefined when he can. Clubs only lend players they do not
 * need (outside their best {@link LOAN_CORE}) and who are not far better than your own first team
 * (more than 4 points above your starting eleven's average).
 * `rank` is his place in his own club's squad by rating, 1 being the best.
 */
export function loanBlock(borrower: ClubSide, player: Starter, rank: number): string | undefined {
  if (rank <= LOAN_CORE) return 'He is a key player at his club. They will not lend him.';
  if (ovrOf(player) > xiAverage(borrower) + 4) return 'He is too good to lend to a club like yours.';
  return undefined;
}

/** A player's rank in a squad by rating, 1 being the best. */
export const rankIn = (squad: readonly Starter[], uid: string): number => {
  const p = squad.find((x) => x.uid === uid);
  return p ? 1 + squad.filter((x) => ovrOf(x) > ovrOf(p) || (ovrOf(x) === ovrOf(p) && x.uid < uid)).length : squad.length + 1;
};

export type BidResult = { ok: true; season: Season; message: string } | { ok: false; reason: string; counter?: number };

/**
 * Re-pick a club's best XI after its squad changed: each starting slot keeps its role and takes
 * the highest-rated available player of that role, and the bench is ordered by rating.
 */
export function bestXI(side: ClubSide, squad: Starter[] = squadOf(side), roles: Starter['role'][] = side.starters.map((p) => p.role)): ClubSide {
  const pool = [...squad];
  const starters = roles.map((role) => {
    let best = -1;
    pool.forEach((p, i) => {
      if (p.role === role && (best < 0 || ovrOf(p) > ovrOf(pool[best]))) best = i;
    });
    if (best < 0) throw Error('No player for ' + role);
    return pool.splice(best, 1)[0];
  });
  return tidyTakers({ ...side, starters, bench: pool.sort((a, b) => ovrOf(b) - ovrOf(a)) });
}

/** Free-agent representation, without a running club contract. */
export const freeAgentOf = (p: Starter): Starter => ({ ...initializeAbility(p), years: 0 });

/**
 * Release the weakest players above the registration limit, preserving the current formation's
 * role cover and any borrowed players who must return to their parent clubs.
 */
export function limitSquad(side: ClubSide, protectedUids: ReadonlySet<string> = new Set()): { side: ClubSide; released: Starter[] } {
  const squad = squadOf(side);
  if (squad.length <= MAX_SQUAD_SIZE) return { side, released: [] };
  const needs = roleNeeds(side);
  const counts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  for (const p of squad) counts[p.role]++;
  const released: Starter[] = [];
  for (const p of [...squad].sort((a, b) => ovrOf(a) - ovrOf(b) || a.uid.localeCompare(b.uid))) {
    if (squad.length - released.length <= MAX_SQUAD_SIZE) break;
    if (protectedUids.has(p.uid) || counts[p.role] <= needs[p.role]) continue;
    counts[p.role]--;
    released.push(freeAgentOf(p));
  }
  if (squad.length - released.length > MAX_SQUAD_SIZE) throw Error('Cannot register this squad within the 40-player limit.');
  const removed = new Set(released.map((p) => p.uid));
  return {
    side: bestXI(
      side,
      squad.filter((p) => !removed.has(p.uid)),
    ),
    released,
  };
}

/** Borrowed players may only leave when their loan returns to its owner at rollover. */
export const borrowedUids = (s: Season, clubId: string): Set<string> =>
  new Set(
    marketOf(s)
      .deals.filter((d) => d.kind === 'loan' && d.to === clubId)
      .map((d) => d.uid),
  );

/** Drop set-piece takers who are no longer at the club, so a sale or release never leaves a dangling choice. */
export function tidyTakers(side: ClubSide): ClubSide {
  if (!side.takers) return side;
  const here = new Set([...side.starters, ...side.bench].map((p) => p.uid));
  const kept = Object.fromEntries(Object.entries(side.takers).filter(([, uid]) => here.has(uid)));
  const { takers: _old, ...rest } = side;
  return Object.keys(kept).length ? { ...rest, takers: kept } : rest;
}

export function withoutPlayer(side: ClubSide, uid: string): ClubSide {
  return bestXI(
    side,
    squadOf(side).filter((p) => p.uid !== uid),
  );
}

/**
 * Buy or borrow a player.
 *
 * The selling club refuses to sink below {@link MIN_SQUAD}, to sell its last player of a role it
 * needs, or to accept less than 90% of the asking price; between 90% and 100% it answers with a
 * counter-offer at the asking price. The buyer needs the money and must be under
 * {@link MAX_DEALS}. A loan costs {@link loanFee} and the player goes home at rollover.
 *
 * @param fee offer in k; ignored for loans
 */
export function bid(s: Season, buyerId: string, uid: string, fee: number, kind: 'transfer' | 'loan' = 'transfer'): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  const buyer = s.sides.findIndex((x) => x.id === buyerId);
  const seller = s.sides.findIndex((x) => squadOf(x).some((p) => p.uid === uid));
  if (buyer < 0 || seller < 0) return { ok: false, reason: 'Unknown club or player.' };
  if (buyer === seller) return { ok: false, reason: 'The player is already at your club.' };
  const player = squadOf(s.sides[seller]).find((p) => p.uid === uid)!;
  const market = marketOf(s);
  if (borrowedUids(s, s.sides[seller].id).has(uid)) return { ok: false, reason: 'A borrowed player must return to his parent club.' };
  const price = kind === 'loan' ? loanFee(player) : Math.round(fee);
  if (!Number.isFinite(price) || price < 0) return { ok: false, reason: 'Enter a valid fee.' };
  if (kind === 'loan') {
    const blocked = loanBlock(s.sides[buyer], player, rankIn(squadOf(s.sides[seller]), uid));
    if (blocked) return { ok: false, reason: blocked };
  }
  if (buyer === 0 && squadOf(s.sides[0]).length >= MAX_SQUAD_SIZE)
    return { ok: false, reason: 'Your squad is full (' + MAX_SQUAD_SIZE + '). Release or sell a player first.' };
  if (dealsDone(s, buyerId) >= MAX_DEALS || dealsDone(s, s.sides[seller].id) >= MAX_DEALS)
    return { ok: false, reason: 'A club has reached ' + MAX_DEALS + ' deals this season.' };
  if (squadOf(s.sides[seller]).length <= MIN_SQUAD) return { ok: false, reason: s.sides[seller].name + ' cannot sell: their squad is too small.' };
  const left = squadOf(s.sides[seller]).filter((p) => p.uid !== uid);
  // The starting eleven needs as many players of a role as it has slots for it.
  if (left.filter((p) => p.role === player.role).length < roleNeeds(s.sides[seller])[player.role])
    return { ok: false, reason: s.sides[seller].name + ' cannot spare a ' + player.role + '.' };
  if (balance(s, buyerId) < price) return { ok: false, reason: 'Not enough money. You have ' + balance(s, buyerId) + 'k.' };
  if (kind === 'transfer') {
    const reply = answerOffer(s, player, price);
    if (reply.answer === 'reject') return { ok: false, reason: 'Offer rejected. That is far too low.' };
    if (reply.answer === 'counter') return { ok: false, reason: 'They want ' + reply.price + 'k.', counter: reply.price };
  }
  const protectedUids = borrowedUids(s, buyerId);
  if (kind === 'loan') protectedUids.add(uid);
  const limited = limitSquad(bestXI(s.sides[buyer], [...squadOf(s.sides[buyer]), { ...player, leagueTier: s.sides[buyer].leagueTier ?? 1 }]), protectedUids);
  if (limited.released.some((p) => p.uid === uid)) return { ok: false, reason: 'The squad is full and this player would be released.' };
  const sides = s.sides.map((x, i) => {
    if (i === seller) return withoutPlayer(x, uid);
    if (i === buyer) return limited.side;
    return x;
  });
  const pool = limited.released.length ? [...(market.pool ?? []), ...limited.released] : market.pool;
  const deal: Deal = { kind, uid, from: s.sides[seller].id, to: buyerId, fee: price, round: s.log.length };
  // Selling a player who came with a sell-on clause pays the old club its share.
  const clause = kind === 'transfer' && seller === 0 ? s.sellOns?.[uid] : undefined;
  const extra: Deal[] = clause
    ? [{ kind: 'sellon', uid, from: s.sides[0].id, to: s.sides[0].id, fee: Math.round((price * clause.pct) / 100), round: s.log.length }]
    : [];
  const { [uid]: _gone, ...otherClauses } = s.sellOns ?? {};
  void _gone;
  return {
    ok: true,
    season: {
      ...s,
      sides,
      ...(clause ? { sellOns: Object.keys(otherClauses).length ? otherClauses : undefined } : {}),
      market: { ...market, ...(pool ? { pool } : {}), deals: [...market.deals, deal, ...extra] },
    },
    message:
      (kind === 'loan' ? 'Loaned ' : 'Signed ') +
      player.name +
      ' for ' +
      price +
      'k.' +
      (limited.released.length ? ' Released ' + limited.released.map((p) => p.name).join(', ') + '.' : ''),
  };
}

/** Sell a player of the managed club to the club that offers most. Used for the user's own squad. */
export function sell(s: Season, sellerId: string, uid: string, buyerId: string): BidResult {
  const seller = s.sides.find((x) => x.id === sellerId);
  const player = seller && squadOf(seller).find((p) => p.uid === uid);
  if (!player) return { ok: false, reason: 'Unknown player.' };
  // Rivals pay the asking price: selling is a decision, haggling is not modelled.
  return bid(s, buyerId, uid, askingPrice(s, player));
}

/** Raise a staff department by one level, paying {@link upgradeCost}. */
export function upgradeStaff(s: Season, clubId: string, role: StaffRole, section?: StandSection): BidResult {
  if (s.unemployed) return { ok: false, reason: 'You are unemployed.' };
  if (section !== undefined && (role !== 'stadium' || !(STAND_SECTIONS as readonly string[]).includes(section))) return { ok: false, reason: 'No such stand.' };
  if (role === 'stadium' && stadiumWork(s, clubId) > 0) return { ok: false, reason: 'The stadium extension is still being built.' };
  const level = staffOf(s, clubId)[role];
  if (level >= MAX_STAFF_LEVEL) return { ok: false, reason: 'Already at the top level.' };
  const cost = upgradeCost(level + 1);
  if (balance(s, clubId) < cost) return { ok: false, reason: 'Not enough money. It costs ' + cost + 'k.' };
  const market = marketOf(s);
  let stand = section;
  if (role === 'stadium') {
    // Without a choice, extend the smallest stand.
    const stands = standsOf(s, clubId, true);
    stand ??= STAND_SECTIONS.reduce((best, k) => (stands[k] < stands[best] ? k : best), STAND_SECTIONS[0]);
    if (stands[stand] >= MAX_STAND_LEVEL) return { ok: false, reason: 'That stand is fully built.' };
  }
  const deal: Deal = { kind: 'staff', uid: role, from: clubId, to: clubId, fee: cost, round: s.log.length, ...(stand ? { section: stand } : {}) };
  return {
    ok: true,
    season: { ...s, market: { ...market, deals: [...market.deals, deal] } },
    message: role === 'stadium' ? 'Started building the ' + (stand ?? 'main') + ' stand extension.' : 'Upgraded the ' + role + ' department.',
  };
}

/**
 * Season rollover for the market: loaned players go home, budgets carry over, staff keep the
 * levels they reached, and the deal list restarts.
 */
export function rolloverMarket(s: Season): { sides: ClubSide[]; market: Market } {
  let sides = s.sides;
  const m = marketOf(s);
  for (const d of m.deals) {
    if (d.kind !== 'loan') continue;
    const borrower = sides.findIndex((x) => x.id === d.to);
    const owner = sides.findIndex((x) => x.id === d.from);
    const player = borrower < 0 ? undefined : squadOf(sides[borrower]).find((p) => p.uid === d.uid);
    if (!player) continue;
    // A loan from a club outside the league ends with the player leaving; he returns to the world pool.
    if (owner < 0) {
      sides = sides.map((x, i) => (i === borrower ? withoutPlayer(x, d.uid) : x));
      continue;
    }
    // Lineups are rebuilt by the summer intake, which also fills any role the loan return leaves short.
    sides = sides.map((x, i) =>
      i === borrower
        ? { ...x, starters: x.starters.filter((p) => p.uid !== d.uid), bench: x.bench.filter((p) => p.uid !== d.uid) }
        : i === owner
          ? { ...x, bench: [...x.bench, { ...player, leagueTier: x.leagueTier ?? 1 }] }
          : x,
    );
  }
  const budgets: Record<string, number> = { ...m.budgets },
    staff: Record<string, Staff> = { ...m.staff };
  for (const x of s.sides) {
    // Instalments still owed are settled in the summer.
    const unpaid = m.deals.reduce((a, d) => a + (d.plan ? (d.fee - paidOf(d, s.log.length)) * (d.from === x.id ? 1 : d.to === x.id ? -1 : 0) : 0), 0);
    budgets[x.id] = balance(s, x.id) + unpaid;
    staff[x.id] = staffOf(s, x.id, true);
  }
  const traded = aiTransfers(sides, budgets, s.seed, s.year);
  const heads = { ...m.heads };
  for (const d of m.deals) {
    const h = d.kind === 'hire' ? parseHire(d.uid) : undefined;
    if (h && d.to === s.sides[0].id) heads[h.role] = h.head;
    if (d.kind === 'sack' && d.to === s.sides[0].id) delete heads[d.uid as StaffRole];
  }
  const stands = standsOf(s, s.sides[0].id, true);
  const grounds = groundsOf(s);
  return {
    sides: traded.sides,
    market: {
      budgets: traded.budgets,
      staff,
      deals: [],
      ...(Object.keys(heads).length ? { heads } : {}),
      ...(STAND_SECTIONS.some((k) => stands[k]) ? { stands } : {}),
      ...(m.shortlist?.length ? { shortlist: m.shortlist } : {}),
      ...(grounds.length ? { grounds } : {}),
      ...(m.training ? { training: m.training } : {}),
      ...(debtAfterSummer(s) > 0 ? { debt: debtAfterSummer(s) } : {}),
    },
  };
}

/** A club never spends more than this share of its budget on one summer signing. */
const AI_SPEND = 0.4;
/** A target must beat the buyer's weakest starter in that role by this many rating points. */
const AI_UPGRADE = 3;

/**
 * Summer transfers between the computer-run clubs. The managed club (index 0) is left alone, so
 * the player's squad only changes by their own decisions. In a repeatable order each club buys at
 * most one player: the best one at another club that is a clear upgrade on its weakest starter in
 * that role, costs no more than {@link AI_SPEND} of its budget, and that the seller can spare.
 * The fee moves between budgets, so money is conserved.
 */
export function aiTransfers(
  sidesIn: ClubSide[],
  budgetsIn: Record<string, number>,
  seed: number,
  year: number,
): { sides: ClubSide[]; budgets: Record<string, number>; moves: { uid: string; from: string; to: string; fee: number }[] } {
  let sides = sidesIn;
  const budgets = { ...budgetsIn };
  const moves: { uid: string; from: string; to: string; fee: number }[] = [];
  const order = sides
    .map((_, i) => i)
    .filter((i) => i > 0)
    .sort((a, b) => hash(seed, year, a, 'ai') - hash(seed, year, b, 'ai'));
  // The asking price only needs the seed, so a stand-in season carrying it is enough.
  const priceOf = (p: Starter) => askingPrice({ seed } as Season, p);
  for (const b of order) {
    const buyer = sides[b];
    if (squadOf(buyer).length >= MAX_SQUAD_SIZE) continue;
    const worst = (role: Starter['role']) => Math.min(...buyer.starters.filter((p) => p.role === role).map(ovrOf));
    let pick: { p: Starter; from: number; fee: number } | undefined;
    sides.forEach((seller, from) => {
      if (from === 0 || from === b || squadOf(seller).length <= MIN_SQUAD) return;
      const needs = roleNeeds(seller);
      for (const p of squadOf(seller)) {
        if (!buyer.starters.some((q) => q.role === p.role) || ovrOf(p) < worst(p.role) + AI_UPGRADE) continue;
        if (squadOf(seller).filter((q) => q.role === p.role).length <= needs[p.role]) continue;
        const fee = priceOf(p);
        if (fee > budgets[buyer.id] * AI_SPEND) continue;
        if (!pick || ovrOf(p) > ovrOf(pick.p) || (ovrOf(p) === ovrOf(pick.p) && p.uid < pick.p.uid)) pick = { p, from, fee };
      }
    });
    if (!pick) continue;
    const { p, from, fee } = pick;
    sides = sides.map((x, i) => (i === from ? withoutPlayer(x, p.uid) : i === b ? bestXI(x, [...squadOf(x), { ...p, leagueTier: x.leagueTier ?? 1 }]) : x));
    budgets[buyer.id] -= fee;
    budgets[sides[from].id] += fee;
    moves.push({ uid: p.uid, from: sides[from].id, to: buyer.id, fee });
  }
  return { sides, budgets, moves };
}

/** Validate stored market data; throws on anything a valid game could not have produced. */
export function validateMarket(value: unknown, clubIds: ReadonlySet<string>, uids: ReadonlySet<string>): Market | undefined {
  if (value === undefined) return undefined;
  const m = value as Market;
  if (!m || typeof m !== 'object' || !m.budgets || !m.staff || !Array.isArray(m.deals) || m.deals.length > Math.max(64, clubIds.size * (clubIds.size - 1) + 32))
    throw Error('Invalid market');
  for (const id of clubIds) {
    const st = m.staff[id];
    if (
      !Number.isFinite(m.budgets[id]) ||
      !st ||
      STAFF_ROLES.some((r) => st[r] !== undefined && (!Number.isInteger(st[r]) || st[r] < 0 || st[r] > MAX_STAFF_LEVEL))
    )
      throw Error('Invalid market');
  }
  const known = new Set(uids);
  if (Array.isArray(m.pool)) for (const p of m.pool) if (typeof p?.uid === 'string') known.add(p.uid);
  for (const d of m.deals) {
    const ok =
      ['transfer', 'loan', 'staff', 'renewal', 'free', 'hire', 'scout', 'advert', 'sack', 'borrow', 'repay', 'ground', 'sellon'].includes(d?.kind) &&
      (clubIds.has(d.from) || ((d.kind === 'transfer' || d.kind === 'loan') && typeof d.from === 'string' && d.from.length > 0 && d.from.length < 400)) &&
      clubIds.has(d.to) &&
      Number.isFinite(d.fee) &&
      d.fee >= 0 &&
      Number.isInteger(d.round) &&
      d.round >= 0 &&
      (d.addon === undefined || (d.kind === 'transfer' && !d.plan && Number.isInteger(d.addon) && d.addon > 0 && d.addon < d.fee)) &&
      (d.plan === undefined || (d.kind === 'transfer' && Number.isInteger(d.plan) && d.plan >= 2 && d.plan <= MAX_INSTALMENTS)) &&
      (d.section === undefined || (d.kind === 'staff' && d.uid === 'stadium' && (STAND_SECTIONS as readonly string[]).includes(d.section))) &&
      (d.watchLength === undefined || (d.kind === 'scout' && Number.isInteger(d.watchLength) && d.watchLength >= 1 && d.watchLength <= 4)) &&
      (d.kind === 'staff' || d.kind === 'advert' || d.kind === 'sack'
        ? (STAFF_ROLES as readonly string[]).includes(d.uid) && d.from === d.to
        : d.kind === 'hire'
          ? parseHire(d.uid) !== undefined && d.from === d.to
          : d.kind === 'ground'
            ? parseGround(d.uid) !== undefined && d.from === d.to
            : d.kind === 'borrow' || d.kind === 'repay'
              ? d.uid === 'bank' && d.from === d.to
              : d.kind === 'scout'
                ? typeof d.uid === 'string' && d.uid.length > 0 && d.uid.length < 64 && d.from === d.to
                : known.has(d.uid) && (d.kind === 'transfer' || d.kind === 'loan' || d.from === d.to));
    if (!ok) throw Error('Invalid deal');
  }
  if (m.heads !== undefined) {
    if (typeof m.heads !== 'object' || m.heads === null) throw Error('Invalid market');
    for (const [role, h] of Object.entries(m.heads))
      if (
        !(STAFF_ROLES as readonly string[]).includes(role) ||
        !h ||
        typeof h.name !== 'string' ||
        !/^[\p{L}' .-]{1,40}$/u.test(h.name) ||
        !Number.isInteger(h.ability) ||
        h.ability < 1 ||
        h.ability > 20
      )
        throw Error('Invalid market');
  }
  if (m.stands !== undefined) {
    if (typeof m.stands !== 'object' || m.stands === null) throw Error('Invalid market');
    for (const [k, v] of Object.entries(m.stands))
      if (!(STAND_SECTIONS as readonly string[]).includes(k) || !Number.isInteger(v) || (v as number) < 0 || (v as number) > MAX_STAND_LEVEL)
        throw Error('Invalid market');
  }
  if (m.grounds !== undefined && (!Array.isArray(m.grounds) || m.grounds.length > GROUND_PLOTS || m.grounds.some((g) => !parseGround(g?.kind + '@' + g?.plot))))
    throw Error('Invalid market');
  if (m.debt !== undefined && !(Number.isFinite(m.debt) && m.debt >= 0 && m.debt <= 1e7)) throw Error('Invalid market');
  if (m.training !== undefined) validateTraining(m.training);
  if (m.scoutMode !== undefined && !['normal', 'fast', 'complete'].includes(m.scoutMode)) throw Error('Invalid market');
  if (m.shortlist !== undefined) {
    if (!Array.isArray(m.shortlist) || m.shortlist.length > 20 || m.shortlist.some((u) => typeof u !== 'string' || !u || u.length > 64))
      throw Error('Invalid market');
  }
  if (m.pool !== undefined) {
    if (!Array.isArray(m.pool) || m.pool.length > MAX_FREE_AGENTS) throw Error('Invalid market');
    const seen = new Set<string>();
    for (const p of m.pool) {
      if (
        !p ||
        typeof p.uid !== 'string' ||
        !p.uid ||
        p.uid.length > 64 ||
        typeof p.name !== 'string' ||
        !p.name ||
        p.name.length >= 180 ||
        /[<>]/.test(p.name) ||
        uids.has(p.uid) ||
        seen.has(p.uid) ||
        !['GK', 'DEF', 'MID', 'FWD'].includes(p.role) ||
        !validAbility(p) ||
        !Number.isInteger(p.ovr) ||
        p.ovr! < 1 ||
        p.ovr! > 99 ||
        ![p.speed, p.drain].every((n) => Number.isFinite(n) && n >= 0.8 && n <= 1.2)
      )
        throw Error('Invalid market');
      seen.add(p.uid);
    }
  }
  return m;
}

/** Throw unless a saved training plan is well formed. */
function validateTraining(t: Training): void {
  const roles = ['DEF', 'MID', 'FWD'];
  const ok =
    typeof t === 'object' &&
    t !== null &&
    ['light', 'normal', 'intense'].includes(t.intensity) &&
    ['balanced', 'attack', 'defence', 'fitness'].includes(t.plan) &&
    (t.sessions === undefined ||
      (typeof t.sessions === 'object' &&
        t.sessions !== null &&
        Number.isInteger(t.sessions.week) &&
        t.sessions.week >= 1 &&
        Array.isArray(t.sessions.uids) &&
        t.sessions.uids.length <= 2 &&
        t.sessions.uids.every((u) => typeof u === 'string' && !!u && u.length <= 64))) &&
    typeof t.retrain === 'object' &&
    t.retrain !== null &&
    Object.keys(t.retrain).length <= 2 &&
    Object.values(t.retrain).every(
      (r) =>
        roles.includes(r.to) &&
        Number.isInteger(r.original) &&
        r.original >= 1 &&
        r.original <= 99 &&
        Number.isInteger(r.owed) &&
        r.owed >= 0 &&
        r.owed <= 99 &&
        (r.stage === 0 || r.stage === 1),
    );
  if (!ok) throw Error('Invalid market');
}
