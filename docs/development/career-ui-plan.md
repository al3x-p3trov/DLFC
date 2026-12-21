# Career UI plan: many screens, one hub

> The manager's second brief (full leagues, calendar, new hub layout and more) is planned in `docs/development/career-revamp-plan.md`. Where the two disagree, the revamp plan wins.

## Why

Today the career is a dialog full of text. The goal is a career that is **visual** and **deep**, in the way club-management modes of console and mobile football games are (Dream League Soccer is the feel reference): a hub, tiles that open their own screens, cards you can look at, and a match flow with a line-up before and a result after. It is also where every feature from the original Dream FC plan (`C:\Users\HP\Downloads\dls\PLAN.md`) lives. We changed engine for good reasons (too much time on 3D animation), not to drop features.

## Ground rules

- **Many screens, not one.** A hub of panels; each panel opens its own screen, and some screens have panels of their own. Back always goes up one level; a Home button goes to the hub.
- **Original design, genre conventions.** Dream League Soccer is someone else's copyrighted game. We copy the *conventions* (hub with panels, card grids, pitch board, budget chip, result screen), not its art, icons, logos, names or wording. Club badges are generated from the name and colours. No real crests or kits.
- **Game logic stays in `src/game/`.** The screens call the same functions the text panel calls. New features are added there first, with tests, then given a screen.
- Landscape and touch first (44 px targets), keyboard and mouse too. Reduced motion respected; every status also in words; text is escaped.

## Flow

```
Main menu ─ Career
  └─ Saved career screen (when a save exists) or new career form
     Career entry: Continue (saved career) · New career (country → division → club, with generated divisions and Create a club; format and scouting speed)
       └─ Read-only club preview (Club, Squad, Finances, Academy) → Start career
          └─ Loading screen (short; progress bar and a football tip)
            └─ CAREER HUB  (top bar: badge, club, season, division, budget chip · Home · Back)
                 ├─ Next match card (division, matchday, crests, league positions) ─ Line-up ─ [Play · Simulate · Holiday] ─ Result ─ back to hub
                 ├─ Team management ─ Squad, Tactics, Set pieces, Line-up
                 ├─ Player development ─ Training, Academy
                 ├─ Statistics ─ League table, Fixtures and results, Calendar, team and player stats, Leaders, Records, Compare
                 ├─ Transfers ─ Search, Shortlist, Contracts, Free agents, Loans, Scouting, Sell
                 ├─ My club ─ Finances, Stadium, Staff, Board, Inbox
                 ├─ My profile ─ Manager jobs, Backup and restore, Reputation, Leave the career
                 ├─ Club ticker ─ Fan approval, club value, stadium name, division
                 └─ Season end (summary, then next season)
```

## Original features, mapped to screens

Status: **built** = game logic and tests exist (a text UI exists); **screen** = built and has its own screen; **planned** = not built yet.

| Original feature | Where it lives | Status |
|---|---|---|
| Fixtures, results, table, simulate, holiday | Hub, Statistics | built, screen in phase 1 |
| Fitness, injuries, suspensions | Team management → Squad | built |
| Formations, mentality, set-piece takers | Team management → Tactics, Set pieces | built |
| Transfers, loans, budgets | Transfers → Search, Sell | built |
| Contracts, renewals, free agents, wages | Transfers → Contracts, Free agents | built |
| Staff departments, facilities, stadium build | My club → Staff, Stadium | built (departments only) |
| Academy age-group boxes U9–U21, promotion from 14, regional youth rating, training facilities | Player development → Academy | built |
| Scouted rating ranges | Transfers → Search | built (ranges only) |
| Inbox | My club → Inbox | built (derived feed) |
| Manager jobs, resign, unemployment | My profile | built |
| National pyramids, promotion, relegation, playoffs | Career season | built (model awaiting integration) |
| Domestic cups, continental league phase | Career season | built (model) |
| International tournaments, national-team management | Career season | built (model awaiting integration) |
| Backup and restore | My profile | built |
| Named heads of physio, fitness coach, assistant and chief scout, with hiring | My club → Staff → Hire | built, screen |
| Scouting desk: shortlist, assignments, written reports | Transfers → Scouting | built, screen (assignment length announced in Inbox) |
| Shortlists, rumours, deadline day, bidding wars | Transfers | planned |
| Negotiation stages, fees in instalments, add-ons, clauses, swaps | Transfers | planned |
| Player attributes, FIFA overall, form and morale, six-number card | Squad, player screen | built, screen (tap any player card) |
| Roles and instructions, saved line-ups, squad ranks, captain | Team management | planned |
| Team training plan, schedule, two weekly extra sessions, position retraining | Player development → Training | built, screen |
| Finances: income sources, investments, loans, forecasts, fair play | My club → Finances | planned (basic balance only) |
| Stats: player and team, leaders, records, comparison | Statistics | built, screens |
| Dressing room: groups, leaders, team talks | Team management | planned |
| Board goals, sacking, reputation, press conferences and events | My club → Board, hub press card | built, screens (events open) |
| Youth scouting, mentors, youth loans, youth leagues | Player development → Academy | planned |
| Club grounds on a grid: stands, training pitches, shop, hotel… | My club → Stadium | planned |
| Classic mode, challenge scenarios, trophy room, fan mood | Statistics, My profile | planned |
| Rest-of-the-world player pool for scouting | Transfers → Scouting | planned (needs data) |
| Create a club: name, colours, badge, stadium, start in a chosen league's bottom tier | Career entry → New career → Create a club | planned |
| Career with a generated club (levels 3 and 4 of each country) | Career entry → New career | planned |
| Real logos for first-division clubs | everywhere a badge is drawn | loader built; logo files are the owner's to supply (see `docs/governance/club-logos.md`) |
| No cap on seasons | Career | verified: 200 seasons tested |

Transfers search the whole player database first and then list name, position, age, club and value; the player screen carries the buy, loan, scout and shortlist actions. Deals are only possible while a window is open, and rival clubs may outbid you, especially in the last week of a window. A loan abroad ends with the player leaving at the end of the season.

Career progress and league results use matchday numbers. Each matchday contains one game per pair of clubs, with a bye in divisions with an odd number of clubs. The calendar begins on the first Saturday in August, lists Monday–Friday training days and marks the summer and January transfer windows.

Transfer values are calibrated around 5m at 65 CA, 50m at 80 and 150m at 90 for a 24-year-old top-division midfielder, adjusted for age, potential, position and tier. Wages follow value and contract length. Ability develops each week from age, match minutes, coaching and training. Players age every summer and retire between age 39 and 43.

Scouting speed is chosen once at career creation. Normal follows the scout’s ability, Faster takes a single matchday per assignment, and Already scouted makes ratings exact from the start.

Position colours are shared by player cards, profile badges and line-up markers: goalkeepers amber, defenders blue, midfielders green and attackers red. The position is also written on each card or badge; both sides of the pitch use the same colours.

## Building blocks (`src/ui/career/`)

`shell.ts` (full-screen shell with a view stack, top bar and Back/Home), `kit.ts` (escaping, `Badge`, `Tile`, `Card`, `Pips`, `RingMeter`, `StatBar`, `CoinChip`), one file per area of views (`hub`, `club`, `market`, `competitions`, `manager`), and `loading.ts`. A view is `{ id, title, render(box, ctx) }`. The context carries the current season and the actions (`mutate`, `transact`, `simulate`, `launch`), and the shell re-renders the current view after each change so every screen is always up to date.

## Phases

1. **Shell and flow (done).** Career entry (continue or new), loading screen, hub with the Next match card, Market, Club and Competitions panels, Manager, and a "Back to career" return after a match.
2. **Club (done).** Finances, Academy, Stadium, Staff, Inbox and Team management (Squad, Tactics, Set pieces) as their own screens.
3. **Market (done).** Transfers, Sell, Contracts and Free agents as card screens with filters.
4. **Match flow.** Line-up screen before, result screen after, animated Simulate.
5. **Competitions and season end.** Table with bands, brackets, international tournament, season summary.
6. **Depth.** Work down the "planned" rows above, one feature at a time: game logic and tests first, then its screen. Player attribute cards and finances come first.
7. **Polish.** Transitions, empty and error states, accessibility, phone performance, screenshots.
8. **Retire `leaguePanel.ts`** (done: deleted, `Launch` now lives in `roster.ts`).

## How we check it

Unit tests for each block and for each screen's actions calling the right game function; Chrome screenshots of every screen at phone-landscape and desktop sizes with the real database; a long career run through the UI actions; and your iPhone play-test notes feeding the next phase.

## Not in scope

Dream League Soccer's artwork, icons, fonts, music or wording; online features, coin stores and microtransactions; real crests and kits.
