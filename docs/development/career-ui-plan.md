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
  └─ Career entry: Continue (saved career) · New career (country → league → club → 5v5/11v11)
       └─ Loading screen (short; progress bar and a football tip)
            └─ CAREER HUB  (top bar: badge, club, season, division, budget chip · Home · Back)
                 ├─ Next match card ─ Line-up ─ [Play · Simulate · Holiday] ─ Result ─ back to hub
                 ├─ MARKET
                 │    ├─ Transfers (buy / loan, cards, filters, scouted ratings)
                 │    ├─ Sell
                 │    ├─ Contracts (renew)
                 │    ├─ Free agents
                 │    ├─ Scouting (knowledge, assignments, reports)          [planned]
                 │    └─ Shortlist and negotiations                           [planned]
                 ├─ CLUB
                 │    ├─ Finances (balance, wage bill, income, deals)
                 │    ├─ Academy (U9–U21 ladder, regional rating, intake)
                 │    ├─ Stadium and facilities (levels, build progress)
                 │    ├─ Staff (departments now; named staff members planned)
                 │    ├─ Inbox
                 │    └─ Team management
                 │         ├─ Squad (cards, fitness, injuries, contracts)
                 │         ├─ Tactics (formation, approach; roles planned)
                 │         └─ Set pieces (takers)
                 ├─ COMPETITIONS
                 │    ├─ League table and fixtures
                 │    ├─ Domestic cup, continental competition               [model built]
                 │    └─ National leagues and international tournament
                 ├─ MANAGER
                 │    ├─ Jobs (resign, offers)
                 │    ├─ Backup and restore
                 │    └─ Reputation and history                               [planned]
                 └─ Season end (summary, then next season)
```

## Original features, mapped to screens

Status: **built** = game logic and tests exist (a text UI exists); **screen** = built and has its own screen; **planned** = not built yet.

| Original feature | Where it lives | Status |
|---|---|---|
| Fixtures, results, table, simulate, holiday | Hub, Competitions | built, screen in phase 1 |
| Fitness, injuries, suspensions | Team management → Squad | built |
| Formations, mentality, set-piece takers | Team management → Tactics, Set pieces | built |
| Transfers, loans, budgets | Market → Transfers, Sell | built |
| Contracts, renewals, free agents, wages | Market → Contracts, Free agents | built |
| Staff departments, facilities, stadium build | Club → Staff, Stadium | built (departments only) |
| Academy U9–U21, regional youth rating, training facilities | Club → Academy | built |
| Scouted rating ranges | Market → Transfers | built (ranges only) |
| Inbox | Club → Inbox | built (derived feed) |
| Manager jobs, resign, unemployment | Manager | built |
| National pyramids, promotion, relegation, playoffs | Competitions | built |
| Domestic cups, continental league phase | Competitions | built (model) |
| International tournaments, national-team management | Competitions | built (model) |
| Backup and restore | Manager | built |
| Named heads of physio, fitness coach, assistant and chief scout, with hiring | Club → Staff → Hire | built, screen |
| Scouting desk: shortlist, assignments, written reports | Market → Scouting | built, screen |
| Shortlists, rumours, deadline day, bidding wars | Market | planned |
| Negotiation stages, fees in instalments, add-ons, clauses, swaps | Market | planned |
| Player attributes, FIFA overall, form and morale, six-number card | Squad, player screen | built, screen (tap any player card) |
| Roles and instructions, saved line-ups, squad ranks, captain | Team management | planned |
| Training schedule, individual focus, position retraining | Club → Training | built, screen |
| Finances: income sources, investments, loans, forecasts, fair play | Club → Finances | planned (basic balance only) |
| Stats: player and team, leaders, records, comparison | Competitions → Stats | built, screens |
| Dressing room: groups, leaders, team talks | Team management | planned |
| Board goals, sacking, reputation, press conferences and events | Club → Board, hub press card | built, screens (events open) |
| Youth scouting, mentors, youth loans, youth leagues | Club → Academy | planned |
| Club grounds on a grid: stands, training pitches, shop, hotel… | Club → Stadium | planned |
| Classic mode, challenge scenarios, trophy room, fan mood | Competitions, Manager | planned |
| Rest-of-the-world player pool for scouting | Market → Scouting | planned (needs data) |
| Create a club: name, colours, badge, stadium, start in a chosen league's bottom tier | Career entry → New career → Create a club | planned |
| Career with a generated club (levels 3 and 4 of each country) | Career entry → New career | planned |
| Real logos for first-division clubs | everywhere a badge is drawn | loader built; logo files are the owner's to supply (see `docs/governance/club-logos.md`) |
| No cap on seasons | Career | verified: 200 seasons tested |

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
8. **Retire `leaguePanel.ts`** once nothing links to it.

## How we check it

Unit tests for each block and for each screen's actions calling the right game function; Chrome screenshots of every screen at phone-landscape and desktop sizes with the real database; a long career run through the UI actions; and your iPhone play-test notes feeding the next phase.

## Not in scope

Dream League Soccer's artwork, icons, fonts, music or wording; online features, coin stores and microtransactions; real crests and kits.
