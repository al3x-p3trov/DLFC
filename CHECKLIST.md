# Dream FC V2 checklist

## Foundation

- [x] Complete | Isolate V2 from Godot and preserve upstream credit and notices.
- [x] Complete | Build original Open Clutch XI and serve on localhost 8770.
- [x] Complete | Brand V2 menu and serve production build on localhost 8771.
- [x] Complete | Validate 20,378 unique FM IDs, 47 ratings per player, 404 squad groups and 11 countries.
- [x] Complete | Build players.json outside the repository.
- [x] Complete | Chrome test of Squads import, player expansion and 47 displayed ratings.
- [x] Complete | TypeScript, production build and 20 match and storage tests.
- [x] Complete | Chrome test from Squads to Brazil versus France kickoff.

## Club match

- [x] Complete | Preserve all position strengths and team IDs. Audit reserve sides, loans and short squads.
- [x] Complete | Test malformed imports, duplicate IDs and retention of the previous valid roster.
- [x] Complete | Select home and away clubs. Validate unique lineups and goalkeepers.
- [x] Complete | Use selected players in match, HUD and results. Verify national mode is unaffected.
- [x] Complete | Confirm full 11v11 fixtures and substitutions.
- [x] Complete | Apply bounded FM pace and stamina changes. Display FC ratings only for unique matches with matching name and date of birth.
- [x] Complete | Restructured the menu into Play / Career / Settings / About, renamed the game DLFC and bundled the player database so Squads and Career load it automatically.
- [ ] Playtest keeper hands, assisted passes, aerial duels, clearances and movement.
- [ ] Test touch and landscape layout on iPhone 16.

## Career

- [x] Complete | Generate four-team schedule and standings with tests.
- [x] Complete | Connect played, simulated and holiday results to one event log.
- [x] Complete | Save, resume, back up and restore, with no duplicate results (tests/market.test.ts backup round-trip, tests/league.test.ts, Chrome reload).
- [x] Complete | Full season, rollover, then offline launch from the service-worker cache in desktop Chrome with the server stopped (emulation, not a real device).
- [ ] Launch offline from the iPhone home screen on a real device.
- [x] Complete | National pyramids for the 11 countries from the roster (two real tiers each, two generated), round-robin schedules, simulated tables, promotion, relegation and continental places, with tests (tests/pyramid.test.ts) and a preview screen.
- [x] Complete | Domestic knockout cups for every country and a two-legged continental cup from league and cup qualifiers, with tests (tests/cups.test.ts) and the preview screen.
- [x] Complete | Promotion playoff for a third top-flight place in England, Spain and Italy (tests/pyramid.test.ts).
- [x] Complete | Saved whole-world league career (`dreamfc-world-v1`), validated on load, with a reset button (tests/worldSave.test.ts).
- [x] Complete | Country promotion slot counts (Belgium 1, Turkey 3, Netherlands 1 plus a playoff place) (tests/pyramid.test.ts).
- [x] Complete | Relegation playoff in Germany and France (tests/pyramid.test.ts).
- [x] Complete | Continental competition with a league phase of groups of four before the two-legged knockout (tests/cups.test.ts).
- [x] Complete | Fitness, injuries, suspensions, bench cover and a three-way approach in the season, with tests (tests/condition.test.ts).
- [x] Complete | Formations for the managed club (4-3-3, 4-4-2, 3-5-2, 5-3-2, 4-5-1) used by the match engine for that side, saved and validated (tests/formation.test.ts). The physio department is the medical staff.
- [x] Complete | Check the approach buttons, formation picker and unavailable-player list in Chrome, then check the set-piece taker pickers.
- [x] Complete | Set-piece takers: name your penalty, free-kick and corner taker; the match uses him when he is on the pitch (tests/setpieces.test.ts).
- [x] Complete | Transfers, loans, budgets, wages and physio and coach staff in the season, with tests (tests/market.test.ts).
- [x] Complete | Check transfer, loan and staff screens in desktop Chrome with the real roster (signing, upgrade, simulate, reload).
- [x] Complete | Scouting network: rival ratings are shown as a range that narrows with the department level and is exact at the top, with tests (tests/scouting.test.ts).
- [x] Complete | AI-to-AI summer transfers: each computer club buys at most one clear upgrade, money is conserved and your squad is never touched (tests/market.test.ts).
- [x] Complete | Assistant manager department: extra summer growth for young players at levels 3 and 5 (tests/academy.test.ts).
- [x] Complete | Player contracts: seasons left, paid renewals, expiry each summer (managed club loses players, computer clubs renew), with tests (tests/contracts.test.ts).
- [x] Complete | Free-agent pool: players your club lets go can be re-signed until next summer (tests/contracts.test.ts).
- [x] Complete | Wages scale with contract length, and computer clubs sign the free agents you leave unsigned (tests/contracts.test.ts).
- [x] Complete | Inbox derived from results, injuries, bans, deals and staff, with tests (tests/inbox.test.ts).
- [x] Complete | Youth academy intake and growth at rollover, and academy and stadium upgrades, with tests (tests/academy.test.ts).
- [x] Complete | Resign, unemployment and job offers between seasons, with tests (tests/jobs.test.ts).
- [x] Complete | Youth ladder U9 to U21 (graduation to the first team at 21), training facilities department, and the youth list in the market panel (tests/youth.test.ts).
- [x] Complete | Regional youth ratings per country and stadium building (an extension takes 4 fixtures and blocks a second one meanwhile) (tests/regions.test.ts).
- [x] Complete | Check the jobs panel, youth list and stadium build status in Chrome.
- [x] Complete | International tournament between national teams (groups and knockout) with tests (tests/internationals.test.ts) and a preview button. Nations are the best players of each country's clubs until the roster carries nationality.
- [x] Complete | Forty-season career test (play, signings, upgrades, job moves, rollovers, save validation) found and fixed a role-cover bug in transfers and loan returns.
- [x] Complete | Reserve sides (every player outside the first-team slot) are never promoted into the top flight.
- [x] Complete | Manage a national team: pick 23 from the country's best 45 and play the tournament with that squad (tests/internationals.test.ts).
- [ ] Test mobile performance on an iPhone and release permissions.

- [x] Complete | Published the built game to https://al3x-p3trov.github.io/DLFC/ from the `gh-pages` branch of `al3x-p3trov/DLFC` (the private player file is not in it; each player loads it on their own device).

## 6. A visual career, many screens (docs/development/career-ui-plan.md)

- [x] Complete | Career UI phase 1: career entry (continue or new), loading screen, shell with Back/Home, hub with Next match card and Market, Club, Competitions and Manager panels, and a Back to career button after a match.
- [x] Complete | Career UI phase 2: Club screens: Finances, Academy, Stadium, Staff, Inbox and Team management (Squad, Tactics, Set pieces).
- [x] Complete | Career UI phase 3: Market screens: Transfers, Sell, Contracts and Free agents as cards with filters.
- [x] Complete | Career UI phase 4: line-up screen on a pitch before every match, an animated result (clock runs, goals appear at their minute), and the result screen after a played fixture (checked by playing a full fixture in Chrome).
- [x] Complete | Career UI phase 5 (part): season-end summary (record, top scorers, final table) and a highlighted champion. Brackets and promotion/relegation bands wait for the cup and pyramid features to join the season.
- [x] Complete | Career UI phase 7: polish. Empty and error states are in every screen, focus styles and reduced-motion are in place, and the new screens show no horizontal overflow at 844 by 390. Store screenshots: `npm run store:shots` saves eight screens to docs/store/.
- [x] Complete | Career UI phase 8: leaguePanel.ts is deleted; the Launch type moved to roster.ts (nothing else used it).

## 9. Playtest fixes (round 1)
- [x] Complete | Loans: clubs only lend players outside their best fourteen and never anyone far better than your own eleven (tests/transfer-realism.test.ts, tests/market.test.ts).
- [x] Complete | A full squad shows a notice and refuses the signing instead of releasing someone; players can be released from their own screen (tests/market.test.ts, tests/contracts.test.ts).
- [x] Complete | Transfer search: only the name is typed; age, rating and value are range pickers (browser-checked).
- [x] Complete | Values match the real world (the best players 200m or more), wages shown per week and scaled, stars and high-potential youngsters cost more (tests/transfer-realism.test.ts).
- [x] Complete | Tactics change the formation only; a ! flags players out of position and each slot can be fixed by hand (tests/formation.test.ts, browser-checked).
- [x] Complete | Squad screen: starters and reserves with contract years, wage, overall and fitness, squad count, a Release button, and sorting of the reserves (browser-checked).
- [x] Complete | Offers: pick an offer as a share of the asking price; clubs accept at their lowest price (90 to 97% of asking), counter just below it and reject far below (tests/market.test.ts).

## 7. Original features still to build (each: game logic and tests, then its screen)

- [x] Complete | Named heads for physio, fitness coach, assistant manager and chief scout: four repeatable candidates each season, signing fees, ability sets the department level, heads persist across summers (tests/staffing.test.ts). Firing, wages per person and the other staff roles (analysts, goalkeeping coach, doctor) are still open.
- [x] Complete | Scouting modes: Normal, Faster (one fixture per watch) or Already scouted (every rating and attribute exact, no assignments), switchable any time on the scouting desk (tests/staffing.test.ts).
- [x] Complete | Scouting desk: shortlist, one assignment at a time (length set by the scout's level), written reports (grade, fit against your weakest starter, price, value, confidence) and exact ratings once watched (tests/staffing.test.ts). Knowledge by country and recruitment meetings wait for the wider player pool.
- [x] Complete | Shortlists, rumours, deadline day and rival bids (shortlist and scouting in tests/staffing.test.ts; deadline day and rival bids in tests/world.test.ts; rumours in tests/inbox.test.ts).
- [x] Complete | Offers, counter-offers and instalments (tests/market.test.ts, browser-checked).
- [x] Complete | Player swaps with league clubs (tests/market.test.ts).
- [x] Complete | Add-ons paid after ten appearances (tests/market.test.ts).
- [x] Complete | Sell-on and release clauses (tests/market.test.ts).
- [x] Complete | Player screen (tap any player card): six-number card and overall, 47 attributes by group, best positions, form, morale, today's rating, fitness, value, wage, contract. Other clubs' players show ranges until scouted (tests/profile.test.ts). Training and individual focus are separate items.
- [x] Complete | Roles and instructions (player instructions, squad ranks, saved line-ups and the captain are done: tests/lineups.test.ts, browser-checked).
- [x] Complete | Training (Club → Training): light, normal or intense schedule (recovery and injury odds in every match), up to three individual programmes (+1 rating a summer, +1 with a level 4 coach, +1 on intense) and position retraining for two reserves at a time that plays at 50%, then 75%, then 90% of the old rating (tests/training.test.ts). Training drills by attribute and per-player training reports are still open.
- [x] Complete | Finances in depth: bank loans with interest, season-end forecast and fair play (tests/finance.test.ts, browser-checked). Investments are folded into stadium and staff upgrades.
- [x] Complete | Stats (Competitions → Stats): team table (record, clean sheets, cards, unbeaten run, form), your players' season lines, league leaders (scorers, minutes, appearances, discipline), season records and a two-player comparison, all recomputed from the results log (tests/stats.test.ts). Assists, ratings per match and all-time records across seasons are still open (they need the match log to store them).
- [x] Complete | Dressing room: groups, leaders, happiness and team talks (tests/club-life.test.ts, browser-checked).
- [x] Complete | Board and press (Club → Board): season goals from club strength (finish place, wins), confidence from results, reputation that buys patience, a first bad season is a warning and a second is the sack at season end, press questions before each match (careful, measured or bold answers pay off after the next result) and board messages in the inbox (tests/board.test.ts). Sacking happens only at the end of a season; random events, board-funded budgets and cup objectives are still open.
- [x] Complete | Youth mentors, youth loans, intake report and youth-league tables (tests/youth.test.ts, browser-checked). The league tables are indicative only; they do not play real matches.
- [x] Complete | Club grounds on a 4 by 3 grid: shop, cafe, car park, hotel and museum with per-fixture income (tests/grounds.test.ts, browser-checked). Training pitches lift training by one level each (two at most; tests/market.test.ts).
- [x] Complete | Trophy room, challenge goals and fan mood (tests/club-life.test.ts, browser-checked).
- [x] Complete | Classic mode: a new career can start with unlimited money (tests/market.test.ts). Money scenarios (rich owner, shoestring) are a "Challenge" choice when starting a career.
- [x] Complete | Rest-of-the-world player pool for scouting: any of the 20,378 roster players can be scouted and signed (tests/world.test.ts).
- [x] Complete | Create a club: name, short name, country and division level (3 to 5), generated squad and three generated rivals (tests/generate.test.ts). Custom badge shapes/colours and a stadium name are still open (the badge colour comes from the name).
- [x] Complete | Generated-club careers: pick a country and division level 3, 4 or 5, choose one of six generated clubs (or roll a new set) and start; players rebuild from their uid so saves stay small. Promotion between divisions is not built.
- [ ] Real club logos for the first division: optional logo files per club (the loader and `docs/governance/club-logos.md` are done; the files are the owner's to supply and clear the rights for).
- [x] Complete | No limit on seasons: a 200-season career with hires and scouting stays valid and its save stops growing (tests/staffing.test.ts).

## 8. Career revamp (docs/development/career-revamp-plan.md)

### 8.0 Quick fixes and the new career start
- [x] Complete | Forwards red everywhere; goalkeepers, defenders and midfielders keep distinct colours (audit cards, pitch, badges, roles; tests/career-kit.test.ts).
- [x] Complete | "Matchday N" / "Week N" wording everywhere instead of "fixture N of 12" (tests/career-kit.test.ts).
- [x] Complete | Remove the National leagues screen and its tile (tests/career-kit.test.ts; pyramid, cups and international tests still pass).
- [x] Complete | Scouting desk: no speed switch, no "a watch takes", no "rating guesses are off by"; inbox message states the length when scouting starts (tests/staffing.test.ts).
- [x] Complete | Scouting speed chosen when a career is created, stored in the save, never changeable (tests/staffing.test.ts and tests/career-kit.test.ts).
- [x] Complete | Squad: one screen with Starting line-up and Reserves tables (name, role, years on contract, wage, overall, fitness; tests/career-kit.test.ts).
- [x] Complete | League table moved under Statistics (tests/career-kit.test.ts).
- [x] Complete | Career start: no Real/Generated switch; one Club column; Country, Division and Club default to None; start disabled until a club is chosen; Create a club beside the club selector (tests/career-kit.test.ts and headless Chrome).
- [x] Complete | Existing save: its own screen with Continue career and New career (headless Chrome, including returning to the same save).
- [x] Complete | Preview screen (dim, read-only Club, Squad, Finances, Academy screens) and a bright Start career screen (tests/career-kit.test.ts and 844×390 headless Chrome).

### 8.1 Hub in the new layout
- [x] Complete | Header card: division, matchday, crests, league positions, Kick off (tests/career-kit.test.ts).
- [x] Complete | Six-button grid: Team management, Player development, Statistics, Transfers, My club, My profile, with the sub-menus of the plan (tests/career-kit.test.ts).
- [x] Complete | Ticker strip: fan approval, club value, stadium name, division (tests/career-kit.test.ts and 844×390 headless Chrome).
- [x] Complete | Fan approval and club value as derived numbers (tests/regions.test.ts); stadium name stored.

### 8.2 Season engine
- [x] Complete | Full leagues: all clubs of a league, double round robin, `2(N-1)` matchdays for even leagues and `2N` with byes for odd leagues (tests/league.test.ts; all 22 roster divisions / 404 clubs verified in Chrome).
- [x] Complete | Calendar: weeks, matchdays, transfer windows, training days; Calendar screen (tests/league.test.ts and tests/career-kit.test.ts).
- [x] Complete | Other matches of a matchday played in the background by a fast model (results, scorers, cards, injuries for every club; tests/league.test.ts and headless Chrome 16-club matchday).
- [x] Complete | Squad limit 40 for every club; the lowest rated above 40 are released to a searchable free-agent pool; AI clubs sign from it (tests/market.test.ts, tests/contracts.test.ts, and real Premier League browser check).
- [x] Complete | Save version 2 with compact results and a size test; promotion and relegation between a country's first and second tiers, with generated tiers linked (tests/league.test.ts and headless Chrome save/reload).
- [x] Complete | Performance budget: a background matchday under 50 ms; 100-season soak test (tests/perf-career.test.ts; all measured matchdays and compact save-size bound passed).

### 8.3 Players, ratings and prices
- [x] Complete | Age, current ability and potential ability for every player (generated, deterministic); potential shown through scouting only (tests/profile.test.ts and tests/scouting.test.ts).
- [x] Complete | Weekly progression by age, training and minutes played: young players grow, after about 30 they stall and slowly decline, faster without minutes (tests/profile.test.ts, tests/training.test.ts, 100-season soak).
- [x] Complete | Realistic values and wages on a calibrated curve; budgets scaled by division; tests pin the price bands (tests/market.test.ts and tests/league.test.ts).

### 8.4 Transfers
- [x] Complete | Search form (position, age, rating, value, country, league, contract, free agents) before any player is listed (tests/world.test.ts; headless browser).
- [x] Complete | Results table (name, position, age, club, value) with sorting; player card on tap with buy, loan, scout and shortlist (tests/world.test.ts; browser: 243 German forwards, signed one, survived a reload).
- [x] Complete | World pool of all players, not only the league clubs; transfer windows from the calendar; rival bids and deadline day; loans abroad end at season end with no duplicates (tests/world.test.ts).

### 8.5 Training
- [x] Complete | One team training plan applied to the whole squad (tests/training.test.ts; browser: Attack plan selected and shown).
- [x] Complete | Two individual sessions a week for any player; replaces the three permanent programmes (tests/training.test.ts; browser: two sessions booked, buttons disabled at zero).

### 8.6 Academy
- [x] Complete | Academy screen of age-group boxes; tap a box for that team's players (tests/youth.test.ts; browser: U21, U19 and U17 boxes, U17 team opened).
- [x] Complete | Automatic promotion by age and manual promotion; promotion to U19, U21 or the first team needs age 14 or more (tests/youth.test.ts; browser: promoted a U17 player to the U19s).
- [x] Complete | Large academies (dozens of players) for big clubs; mid clubs run a few groups; small clubs may have none; each academy level opens a team (tests/youth.test.ts).

### 8.7 Staff
- [x] Complete | Role screen per role: appointed staff, open slots, place an advertisement (tests/staffing.test.ts; browser: Head physio screen, advert placed).
- [x] Complete | Applicants arrive over the next days; hire one (one at once, one more each matchday, four in all; tests/staffing.test.ts).
- [x] Complete | Fire a staff member from the role screen (severance paid, interim head at level 1; tests/staffing.test.ts).

### 8.8 Finances and stadium
- [x] Complete | Ledger of every money movement (src/game/ledger.ts; tests/ledger.test.ts; browser: ledger with running budget).
- [x] Complete | Income screen and Expenditure screen with totals, categories and items (browser: Expenditure screen).
- [x] Complete | Stadium builder: choose a section, then an expansion; ticket income per match and per season shown (tests/ledger.test.ts; browser: main stand extension started).

### 8.9 Polish
- [x] Complete | Tests for every engine change (641 passing), soak and save-size tests (tests/perf-career.test.ts, 200-season staffing soak with adverts and sackings), phone-landscape check at 844x390 (no horizontal overflow on hub, academy, stadium, finances, ledger), docs and changelog.

## 10. Playtest round 2: matches, sound, visuals, less text

### 10.1 Sound
- [x] Complete | No background crowd, chant or murmur: matches keep only effects (kicks, whistles) and goal, cheer and groan sounds (src/audio/audio.ts).

### 10.2 Matches
- [x] Complete | Opponents attack: more forward passes, more shots, less patient passing at the back (src/sim/ai/teamBrain.ts, ATTACK_DRIVE; about 5 to 8 shots a side in 5 sim matches on easy and medium, up from 1).
- [x] Complete | Half time with a banner, a 4 second stop, and teams changing ends (tests/halftime.test.ts).
- [x] Complete | Extra time (2 x 15 minutes) for level knockout cup matches, then penalties as before (tests/halftime.test.ts).
- [x] Complete | Matches are longer: career matches use the match length setting (not 60 seconds), default 8 minutes, 12 and 16 minute options added.
- [x] Complete | Headless play-through of a 2 minute match: half time banner at 45', second half to 90', full time screen, no page errors.

### 10.3 League table team card
- [x] Complete | Tap a club in the league table: a card pops up with the last line-up, recent results, signings and sales, and top scorers, with no finances (src/game/teamCard.ts; tests/market.test.ts; browser: card opened).

### 10.4 Visual club
- [x] Complete | Stadium shown from above: four stands that grow with extensions, hazard stripes while building, tap a stand to select it (src/ui/career/scene.ts; browser).
- [x] Complete | Grounds drawn around the stadium: twelve plots with little buildings, a picture palette, tap a plot to build (browser: built a plot).
- [x] Complete | Trophy room as a shelf of cups and medals, challenges as medal cards (browser).

### 10.5 Less text, friendlier UI
- [x] Complete | Tiles show title and icon only (text moved to the tooltip); stadium, grounds and trophy room are pictures; squad and transfer search are player cards with a coloured rating badge (browser).
- [x] Complete | Touch sizes: 40 px minimum for buttons, selects and table rows on touch screens (CSS only; re-run npm run test:ui-audit on a phone size to confirm).
- [x] Complete | Console 404 on load: data/logos.json now ships (empty). site-config.json stays absent by design (tests/site-config.test.ts), so one expected 404 remains.
- [x] Complete | Tactics on a pitch: tap a player, then another player or a reserve to swap; red discs with ! for players out of position (browser: swapped a reserve in).
- [x] Complete | Hub tile badges: injured or suspended count on Team management, window open dot on Transfers.
- [x] Complete | Generated club crests (six stripe/band/half/chevron/sash patterns, stable per club) and generated player faces on squad cards, transfer results and the player screen (browser: league table crests).
- [x] Complete | Soft menu click sound and a short slide-in when opening a screen (off with reduced motion).
