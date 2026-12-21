# Career revamp: full leagues, a calendar and a Dream League–style hub

Source: the manager's brief with a screenshot of the layout to copy (a header card with the next match, a two-column grid of buttons, a ticker strip at the bottom). We copy the layout only: no coins, no adverts, no borrowed art, names or wording, and no real crests.

Read first: `docs/development/career-ui-plan.md` (screens built so far) and `CHECKLIST.md` section 8 (this plan as tickable items).

## What changes, in one paragraph

Today a career is a four-club mini league with twelve fixtures, a transfer market of about forty players and a screen per feature. The revamp turns it into a real season: every club of the chosen league, a matchday calendar with weeks and transfer windows, the other matches played in the background when you play yours, a world pool of 20,378 players you search, ages and current/potential ratings, realistic prices, squads capped at forty, and a hub and menus laid out like the reference. The biggest change is the season engine (phase 2); almost everything after it depends on it.

## Decisions and assumptions (correct me if any is wrong)

1. **"rb it is 4"** is read as "right now it is 4": the league table must hold every club of the division. League size comes from the database (the real clubs per league, 16 to 20); generated divisions get 16.
2. **Preview and start screens.** After picking a club you land on a dim *preview* screen with four info buttons (Club, Squad, Finances, Academy), each opening its own read-only screen. The bright *Start career* button on that screen begins the game. Dim = look, bright = go.
3. **Scouting speed** (Normal, Faster, Already scouted) is chosen once on the new-career screens and is stored in the save. The scouting desk never offers it and never prints "a watch takes" or "rating guesses are off by". Starting an assignment adds an inbox message that states the length.
4. **Ages and ability are not in the database.** The roster has no age, current ability or potential. We generate them deterministically from the player id and attributes (age 16 to 38 with a realistic spread, potential from age and rating) and say so in the docs; they are not claims about real people.
5. **"Twice a week"** means the calendar has weeks. Each week the manager has two extra training sessions to give to any player; the team plan applies to everyone all week.
6. **Academy minimum age 14** applies to promotion to any older academy team and to the first team. Younger boys stay in their age group until they turn 14.
7. **Background matches** are played with a fast statistical model, not the 3D engine (the engine takes seconds per match; a 20-club matchday has nine others). The match you play or simulate itself still uses the engine.
8. **No old saves** need to work (already agreed), so the save version goes up and old saves are refused with a clear message.
9. National leagues screen is removed; the XI Nations Cup stays in the Play menu.

## The target screens

```
Career start
  If a save exists:  [Continue career]  [New career]        (its own screen)
  New career:        Format 5v5 / 11v11
                     Country [None]  Division [None]  Club [None]   [Create a club]
                     Scouting: Normal / Faster / Already scouted
                     -> Preview (dim): Club | Squad | Finances | Academy     [START CAREER]  (bright)

Hub (copying the layout)
  ┌───────────────────────────────────────────────┐
  │ DIVISION 3 · MATCHDAY 1     HOME v AWAY       │  next-match card: crests, league positions,
  │ [KICK OFF]                  10th     7th      │  press question below it
  ├───────────────────────────────────────────────┤
  │ Team management   | Player development        │
  │ Statistics        | Transfers                 │
  │ My club           | My profile                │
  └───────────────────────────────────────────────┘
  ticker: FAN APPROVAL 50% · CLUB VALUE · STADIUM name · DIVISION

Team management:    Squad (starting line-up + reserves in one screen), Tactics, Set pieces, Line-up
Player development: Training, Academy
Statistics:         League table, Fixtures and results, Calendar, Team stats, Players, Leaders, Records, Compare
Transfers:          Search, Shortlist, Contracts, Free agents, Loans, Scouting
My club:            Finances (Income, Expenditure), Stadium, Staff, Board, Inbox
My profile:         Manager jobs, Backup, Reputation, Leave the career
```

## Workstreams

### 0. Quick fixes (no engine change, do first)
- Forwards are red everywhere (cards, pitch markers, badges, roles); goalkeepers one colour, defenders blue, midfielders green. Audit every place a role is coloured.
- Say "Matchday N" or "Week N", never "Fixture N of 12".
- Remove the National leagues screen and its menu tile.
- Scouting desk: remove the speed switch, "a watch takes" and "rating guesses are off by". Inbox message when scouting starts names the length.
- Squad: one screen, two tables (Starting line-up, Reserves) with name, role, years on contract, wage, overall, fitness.
- League table moves under Statistics.
- Career start: remove the Real/Generated segmented control; one Club column; Country, Division and Club start on "None" and the start button stays disabled until a club is chosen; Create a club sits beside the club selector; a save gets its own Continue/New screen; add the preview screen and bright start screen; scouting speed moves here and is stored (`Season.scoutMode`, no setter).

### 1. Hub in the new layout
Header card with division, matchday, both crests and league positions; the six-button grid above; ticker strip. New derived values: **fan approval** (from results, board confidence and ticket prices, 0 to 100) and **club value** (sum of player values plus stadium and facilities). Stadium name is stored (default generated from the club name).

### 2. Season engine (the foundation)
- Full leagues: `createSeason` takes N clubs (all clubs of a league, from the roster, or generated), double round robin by the circle method, `2(N-1)` matchdays, home/away balanced.
- **Calendar**: matchdays on Saturdays (cup and international slots later), weeks, transfer windows (summer and January), training days, a Calendar screen listing everything upcoming.
- **Background matches**: when the manager plays or simulates a matchday, every other fixture of that matchday is resolved at once with `quickResult(home, away, seed)` (goals from team strength, scorers and cards from squads, fitness and injuries updated for all clubs, not only yours).
- **Squad limit 40** for every club. Above 40, the lowest-rated players are released to a world free-agent pool at the next rollover or signing; the pool is searchable and AI clubs sign from it.
- Save version 2: results store compact lines, other clubs' reports are thinned after each season so a 200-season career stays small (add a size test).
- Rollover handles promotion and relegation between a real first and second tier of the same country; generated tiers 3 to 5 are linked below.
- Performance budget: one background matchday under 50 ms, a whole season under 3 s in the test machine.

### 3. Players: age, current and potential ability, progression, prices
- Every player gets `age`, `current` (CA) and `potential` (PA), 1 to 99, PA at least CA. CA drives the match rating; PA is shown to the manager only through scouting (unscouted: a range; scouted: exact).
- Progression, run weekly: rises fast under 22, slows to 27, flat to 30, then a slow decline from 31 (faster from 34). Training quality (team plan, individual sessions, coach level) raises growth; **minutes played** matter: a player who does not play stalls young and declines faster when old.
- **Realistic prices**: value from CA, PA, age, position and league tier on a curve calibrated to real-world bands (for example a 65-rated 24-year-old in a top league around 3 to 8 million, a 80 about 40 to 70 million, a 90 over 120 million), wages from value, club budgets scaled by division. Tests pin the bands.

### 4. Transfers: search, then results
- Search form first: position, age range, rating range (CA, with fog), value range, country, league, contract running out, free agents only. Nothing is listed until you search.
- Results table: name, age, club, value, with sort. Tap a row for the player card (attributes, CA, PA fogged by scouting, contract, wage, form) and the buy, loan and shortlist actions.
- The pool is the whole world (all 20,378 players plus generated and released ones), not the four league clubs. The "very few players" problem is fixed by this.
- Rival bids, windows (only open during a window, except free agents) and deadline day come from the calendar.

### 5. Training rework
- **Team plan** (attack, defence, fitness, balanced) chosen once and applied to the whole squad every week.
- **Two individual sessions per week** to give to any player: a focus (attribute group) and a one-week boost. Replaces the three permanent programmes. Position retraining stays (90, 75, 50 rule).
- The weekly progression of workstream 3 uses both.

### 6. Academy rework
- Academy is a screen of small boxes, one per age group (U14, U15, U16, U17, U19, U21 and so on). Tap a box to see that team's players.
- Players move up automatically at the set age or when promoted by hand; **promotion to U19, U21 or the first team needs the player to be at least 14**.
- Population: a good academy holds dozens of players in total (for example 40 to 70 for a top club), not two or three.
- **Not every club has an academy.** Academy size depends on club size: only the biggest clubs run six or more age groups; mid clubs run two or three; small clubs may have none, and recruit from the free-agent pool instead. The manager's own club follows the same rule, so a small club can build its academy with money (Stadium and academy upgrades stay).
- AI clubs do not simulate every youngster: they get a yearly intake into their reserves based on their academy size.

### 7. Staff rework
- Click a role (Physio, Coach, Assistant, Scout, Academy staff and so on) to open that role's screen: the staff in the job, the open slots and a button to **place an advertisement** (cost, runs a number of days).
- Applicants arrive over the following days (calendar), each with a name, ability, age and wage ask; hire one.
- **Fire** a staff member from the same screen (pay the notice; the department drops to the next level until a replacement arrives).

### 8. Finances: ledger, income and expenditure screens
- A persistent **ledger** (bounded, summarised after each season) records every movement: wages, transfers, staff, scouting, stadium work, ticket sales, sponsors, prize money, TV.
- Two screens: **Income** and **Expenditure** with totals, a per-category split and the list of items; Finances keeps the balance and forecast.
- **Stadium**: pick a section of the ground (stands, roof, pitch, facilities), then choose an expansion for it. The screen shows ticket income per match and per season, capacity and attendance.

### 9. Polish and verification
Tests for each engine change, a 100-season soak test, a save-size test, accessibility pass on the new screens, a phone-landscape check in the browser, docs and changelog.

## Build order and why

1. **Workstream 0** (days, not weeks): quick wins and the new career start flow.
2. **Workstream 1**: the new hub layout (works on the four-club engine so it can be reviewed early).
3. **Workstream 2**: the season engine. Everything else sits on it.
4. **Workstream 3**: players and prices.
5. **Workstream 4**: transfers on the new pool.
6. Workstreams **5, 6, 7, 8** in any order; each is independent after 2 and 3.
7. **Workstream 9** throughout, with a final pass at the end.

## Risks

- **Save size and speed** with 20 clubs, 40 players and 38 matchdays. Mitigation: compact result lines, thinned reports, the background-match budget and soak tests.
- **Rebalancing** every number that assumed twelve fixtures (board goals, budgets, ticket income, contracts, injuries). Each gets a test and is retuned in the engine phase.
- **Invented ability data** must not be presented as real. Docs and the About screen say ages and potentials are generated.
- Scope: this is the largest change so far. Each workstream ships behind a passing test suite and is deployed on its own.
