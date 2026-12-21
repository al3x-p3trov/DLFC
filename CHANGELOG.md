# Changelog

Notable changes to Open Clutch XI, for players and contributors. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). The browser game has no public API, so versions are read as follows:

| Version part | When it changes |
|---|---|
| **MAJOR** | Saved settings or controls become incompatible without migration |
| **MINOR** | New features or modes |
| **PATCH** | Fixes |

Add entries under **Unreleased** as part of your pull request. The maintainer moves them into a version when releasing (see [docs/development/releasing.md](docs/development/releasing.md)).

## [Unreleased]

### Added
- Player cards, a tappable tactics pitch, generated club crests and player faces, hub badges, a soft menu click and a screen slide-in.
- A "Challenge" choice when starting a career: rich owner (+200m) or shoestring (2m to spend).
- **Matches and sound.** No background crowd, chant or murmur: only effects and goal sounds. Half time with a change of ends, extra time for level knockout cup matches, longer career matches (they follow the match length setting, default 8 minutes, 12 and 16 added), and opponents that attack: far more shots and forward play.
- **Team card and pictures.** Tap a club in the league table for its last line-up, results, signings, sales and scorers. The stadium, grounds and trophy room are now drawn as pictures; hub tiles show only a title and icon.
- **UI audit.** `npm run test:ui-audit` walks every career screen in headless Chrome, presses buttons, and reports layout problems and console errors (see `docs/development/ui-audit.md`). Fixed the Grounds buttons running off a phone screen.
- **Sell-on and release clauses, classic mode.** Take 8% off a fee in return for 10% of a later sale (paid when you sell, shown in the ledger). One player in three has a release clause: pay a fifth over the asking price and no club or rival can refuse. A new career can be Classic: your money is never short.
- **Add-ons and training pitches.** Make a fifth of a fee an add-on paid after ten appearances. Build training pitches on the grounds: each lifts your training by one level (two at most).
- **Player swaps.** On a league player's screen, offer one of your players in part exchange; you pay or receive the difference in asking prices (the other club wants a player within 8 rating points).
- **Instalments.** Pay a transfer in two or three parts, one every six fixtures; unpaid parts are settled in the summer and show in the ledger.
- **Club grounds on a grid.** Twelve plots to build a shop, fan cafe, car park, hotel or museum; each pays per fixture after it opens and stays with the club between seasons.
- **Academy extras.** Pair a youngster with a mentor of 27 or older (potential grows each summer), loan out players of 16 or more (they return better), see the next intake report and youth-league tables for each age group.
- **Bank and forecast.** Borrow up to 50m from the bank (8% interest each summer), repay any time, see the forecast budget at season end and a fair-play check of your wage bill. Loans appear in the ledger.
- **Dressing room, instructions and team talks.** Leaders, age groups, the fans' mood and each player's happiness (from game time against his rank). Give any starter an instruction (get forward, balanced, stay back) and pick a one-match team talk; both nudge pace and stamina.
- **Trophy room.** One honour line per finished season, plus six challenge goals.
- **Squad ranks.** Mark each player Key player, First team, Rotation or Prospect on the squad screen (suggested from his rating); a key player left out of the last match is flagged.
- **Saved line-ups and a captain.** Keep up to five line-ups (formation and eleven) and load them later; players who have left are replaced by the best of their role. Name a captain from the tactics screen; he is shown on the pre-match screen.

### Changed
- **Haggling.** Choose an offer as a share of the asking price. Clubs accept their lowest price (90 to 97% of asking), counter a little below it and reject far below. The squad screen shows the squad count, a Release button and sorting.
- **Tactics change the shape, not the players.** Picking a formation keeps your eleven and moves them to the slots that suit them best. A ! marks anyone out of position, and each slot has a picker to fix it; "Pick the best eleven" fills the shape automatically. A player out of position is a little slower and tires sooner.
- **Realistic transfers.** The best players are now worth 200m or more, and clubs know it: stars cost 2.5% more for every rating point above 75, and young players with room to grow cost up to 40% extra. Wages are shown per week and grow slowly for stars. Money is shown as k, m and bn. Clubs only lend players outside their best fourteen, and never anyone far better than your own first team. A full squad now tells you to release or sell someone instead of releasing a player for you; you can release a player from his own screen. The transfer search uses range pickers (age, rating, value) instead of typed numbers; only the name is typed.

### Added
- **Transfer rumours.** The inbox now carries the odd rumour: a rival watching one of your best players, or a rival's player who may be available. They are repeatable for a given season.
- **Finance screens.** Finances now has Income, Expenditure and Ledger screens: totals per category with the items behind them, and a running budget that always adds up to the real budget.
- **Stadium stands.** Build extensions in one of four stands (main, north, south, east); each adds seats and ticket income, shown per match and per season. Taking a job at another club leaves the old stands and department heads behind.
- **Staff jobs.** Each department head has its own screen. Advertise the job (30k) and applicants arrive over the next matchdays, one at once and one more each matchday. Hire one, or sack the current head for severance; an interim head at level 1 takes over until you hire again.
- **Academy age groups.** The academy is a set of boxes, one per age-group team (U9 to U21); tap a box to see its players. Players move up automatically when they outgrow a group and join the first team at 21, or you promote them sooner; the U19s, the U21s and the first team need a player of at least 14. Not every club has an academy: the biggest clubs run five or more age groups and dozens of players, mid-table clubs three, small clubs none, and each academy level opens one more age group. Computer clubs add reserves in proportion.
- **Worldwide transfers.** Search covers every club in the player database, your league, your country's other divisions and free agents. Buying and loans work across countries, rivals can outbid you (more often on deadline day), deals are only possible while a registration window is open, scouts can be sent to players abroad, and a loan abroad ends with the player leaving at the end of the season. No player can appear at two clubs.

### Removed
- The old `leaguePanel.ts` career panel; the new career screens replaced it.
- **National leagues preview.** The separate career screen and its tile have been removed ahead of full seasons. The XI Nations Cup remains available under Play.

### Fixed
- **Scouting desk.** The current assignment and shortlist take priority. The inbox gives the promised length of every watch, which stays fixed if a new scout is hired.
- **Matchdays.** Career progress, fixtures and dated club messages now display the round of the league season, with both matches in a round sharing a matchday number.
- **Position colours.** Forwards use red on career cards, player badges, pre-match line-ups and match role labels. Goalkeepers are amber, defenders blue and midfielders green.

### Added
- **Transfer search and results.** Filter candidates by position, age, scouted rating, value, country, league, expiring contracts or free agency. Search results come in a sortable table, and each player profile offers recruitment actions.
- **Calibrated player values and wages.** Transfer values now reflect current and potential ability, age, position and division tier. Club starting budgets follow the strength and tier of their squad.
- **Weekly player development.** Young players gain ability through match minutes, coaching and training. Growth slows in the twenties, and older players decline more quickly without minutes. Players age and eventually retire at season rollover.
- **Ages and abilities.** Career players receive repeatable generated ages, current ability and potential ability. Current ability drives selection and match strength, while potential is shown as a scouting range until the player is known. The About screen identifies the generated game values.
- **Career performance checks.** Isolated tests cover the background-matchday budget and 100 seasons across all five divisions, including promotion/relegation and bounded compact saves.
- **Promotion and relegation.** The country’s divisions retain their squads as the managed club moves between levels according to league results. The other divisions use the same seeded league and playoff rules.
- **Compact career saves (version 2).** Match logs use numeric records and a shared player-ID list on disk, keeping full-season backups smaller. Version 1 careers require a new career.
- **Squad registration limit.** Every club registers up to forty players. Overflow at career creation, signing or rollover releases the weakest players with sufficient role cover into the free-agent pool. Computer clubs may recruit free agents, and borrowed players remain protected for their parent club.
- **Matchday results.** Playing or simulating a match now resolves every other match of that round using a seeded statistical model. Rival scores, goals, cards, fitness, injuries and income are recorded in the same season log. Scouting and stadium building count completed matchdays.
- **Season calendar.** Each week lists its Saturday matchday and Monday-to-Friday training days. The calendar marks the summer and January transfer windows and the current week.
- **Full divisions.** A new career includes every club in the chosen division, with home-and-away rounds and byes in odd-sized leagues. Generated divisions contain sixteen clubs, and short real squads receive deterministic cover players to field a legal line-up. The league table, statistics and season objectives use the actual league size.
- **Club ticker.** Fan approval responds to results, the board and ticket prices. Club value includes the squad, stadium and facilities; the name of the stadium and the division stay visible on the hub.
- **Career hub menus.** Six panels lead to Team management, Player development, Statistics, Transfers, My club and My profile. The existing features now sit under these menus, with dedicated shortlist, loans, reputation and matchday-calendar screens.
- **Match header.** The career hub now shows the division, matchday, both crests and the current league positions, with Kick off for your club’s match.
- **Career preview.** Inspect the club, squad, finances and academy on read-only screens before starting. The save is created only when you confirm Start career.
- **Saved career entry.** Opening Career with a save shows Continue career and New career on their own screen. Returning from the new-career form keeps the saved career available.
- **New career selection.** Country, division and club begin unselected. The club selector includes both real and generated divisions, plus an option to create a club in the lower tiers.
- **Statistics navigation.** The league table now opens from Statistics, alongside the team and player numbers. The season summary keeps the final table.
- **Squad tables.** Starting line-up and Reserves appear together with role, contract years, weekly wage, overall rating and fitness. Player names open profiles; injuries and suspensions are visible in the list.
- **Career scouting setting.** Choose Normal, Faster or Already scouted before starting a save. The setting is stored on the career and applies throughout all seasons.
- **Board and press.** Club → Board shows the season's goals, board confidence, your reputation and warnings. A press question before each match can win the board over or cost you; a second bad season gets you sacked.
- **Training.** Player development → Training sets one team plan for the whole squad (balanced, attack, defence or fitness), a light, normal or intense schedule, two extra sessions each week for any player, and position retraining (50%, 75% then 90% of a player's rating over two summers). The old three permanent programmes are gone.
- **Stats screens.** Competitions → Stats shows every club's numbers, your players' appearances, goals and cards, league leaders, season records and a head-to-head comparison of any two players.
- **Scouting modes and new kinds of career.** Scouting can be Normal, Faster or Already scouted (exact ratings and attributes for everyone). A career can now start with a generated club from the third to fifth division of any country, or with a club you create yourself (name, short name, country, division level).
- **Player screen.** Tap any player card in the career to see the six-number card, overall, all attributes by group, best positions, form, morale and today's rating, with scouting ranges for players you have not yet watched.
- **Named staff and a scouting desk.** The physio, fitness coach, assistant manager and chief scout are now people you hire from four candidates each season; their ability sets the department level. Scouting has a shortlist, one assignment at a time, written player reports and exact ratings once a player has been watched. Optional club logo support (`data/logos.json`), with a rights note.
- **Menu polish and match flow.** The main menu is four icon cards; Play, Settings and the career tiles carry line icons and fit a phone in landscape. A career match now opens on a line-up screen (both teams on a pitch), the result replays with a running clock, a played fixture returns to its result, and a finished season has a summary with top scorers.
- **Career as many screens.** Career opens a loading screen and then a hub with Club, Market, Competitions and Manager panels, each opening its own screens: Finances, Academy, Stadium, Staff, Inbox, Team management (Squad, Tactics, Set pieces), Transfers, Sell, Contracts, Free agents, League table, Fixtures, National leagues, Jobs and Backup. Players show as cards with fitness rings, clubs get generated badges, and a simulated fixture ends on a result screen. A played career fixture ends with a Back to career button.
- **New menu, DLFC branding and a bundled player database.** The main menu is now Play, Career, Settings and About. Play holds Kick Off, the XI Nations Cup, Penalty shootout, Practice, Tutorial, Squads, Teams & options and Records; Settings holds Settings and How to play; About is short, with credits and links to Open Clutch XI and DLFC. Career has its own screen with country, league and club pickers. The game is renamed DLFC and ships `data/players.json`, which loads automatically with no file to choose.
- **Contract wages and computer free agents.** A longer contract costs a higher weekly wage (renewing raises it). Computer clubs now sign the best free agents you leave unsigned, paying a signing bonus.
- **11v11 radar.** Full-size pitches get a larger radar with penalty and goal areas (also on phones in landscape), and the 11v11 camera is about 5% closer.
- **Handling changes.** The 11v11 camera sits closer to the action. A human dribbler's touches are shorter so the ball stays at the feet, and a human defender is much more likely to trap an intercepted pass. Touch controls gain a Sprint / Skill button: hold to sprint, tap to do a skill move when attacking (the Switch button on defence was already there).
- **Regional youth ratings and stadium building.** Each country has a youth rating from 1 to 5 that shifts the potential of your academy's children. A stadium extension now takes four fixtures to build and earns nothing until it opens.
- **Youth ladder and training facilities.** Your academy now runs seven age groups, U9 to U21. Children move up a group every summer and the U21s join your first team if good enough. A better academy brings in more children with higher potential, and better training facilities lift the potential they reach.
- **National-team management.** Pick a nation, choose its 23-player squad from the country's best 45 (at least two goalkeepers) and play the international tournament with it.
- **Continental league phase.** The continental cup now starts with groups of four, home and away, before the knockout rounds.
- **Relegation playoffs.** In Germany and France the club just above the drop plays the best club below the promotion places over two legs for a top-flight place.
- **Country promotion rules.** Belgium sends one club up automatically, Turkey three, and the Netherlands one plus a playoff winner.
- **Set-piece takers.** Name who takes your penalties, free kicks and corners; if he is not on the pitch the usual taker steps up.
- **Formations.** Choose 4-3-3, 4-4-2, 3-5-2, 5-3-2 or 4-5-1 for your club in the season panel. The match uses your shape for your side, and the eleven is rebuilt from your best players for it.
- **Saved league world.** The national leagues, cups and continental cup are saved on your device after every season and carry on when you come back.
- **Promotion playoffs.** In England, Spain and Italy the second tier sends up two clubs automatically and a third through a playoff between the next four.
- **Free agents.** Players whose contracts end at your club join a free-agent list, and you can sign them back for a small bonus until the next summer.
- **Contracts.** Players have seasons left on their deals. Renew them in the market panel for a tenth of their value; at the end of a season expired players leave your club unless you cannot do without them.
- **Assistant manager.** A new department; at levels 3 and 5 your young players grow faster each summer.
- **Computer-club transfers.** In the summer the other clubs trade players with each other, so rival squads change from season to season. Your own squad only changes when you decide.
- **Scouting.** Other clubs' players show as a rating range, for example 64-72. Upgrade your scouting network to narrow the range; at the top level it is exact. Your own players are always exact.
- **International tournament preview.** Play a tournament between the 11 nations from the squads screen: groups, then a knockout.
- **National leagues preview.** In Squads, play whole seasons for all 11 countries at once: home-and-away tables, champions, domestic cup winners, a two-legged continental cup, continental places, promotion and relegation. Each country has its two real divisions plus two invented ones below. A preview only: nothing is saved yet.
- **Manager jobs.** Between seasons you can resign and wait unemployed, or take a job offer from another club. How good the offers are depends on how your last season went; a title opens doors to stronger clubs.
- **Youth academy and stadium in the club season.** Each summer your academy delivers two invented prospects (a better academy means better ones), young players improve for three summers, and squads are trimmed to 24. Upgrade the stadium to earn more every match.
- **An inbox for the club season.** News about your club: results, injuries, suspensions, signings, sales and staff upgrades, newest first, rebuilt from the season so it always agrees with it.
- **Transfers, loans, budgets and staff in the club season.** Players now have a rating, a market value and a wage. Buy players from the other clubs (up to four deals a season, offers below 90% of the asking price are refused), loan them for 8% of their value until the end of the season, or sell your own. A budget is kept for every club from match income, wages and deals. Upgrade your physio (fewer, shorter injuries) and fitness coach (faster recovery). Older saved seasons still load.
- **Fitness, injuries, suspensions and approach in the club season.** Players tire with minutes and recover between matches, tired players are slightly slower, injuries come from a repeatable roll, a red card or a fifth yellow earns a one-match ban, and unavailable starters are replaced from the bench. Choose a defensive, balanced or attacking approach for your club. The season screen lists who is unavailable. Older saved seasons still load.

## [0.1.1] - 2026-11-16

### Fixed
- **Links in the GitHub release notes.** Published notes now link to the documents at the release's tag. Relative links like `../../README.md` led nowhere on the release page. Every link is checked before a release is published.
- **Player names no longer hide the action on phones.** On touch screens and small windows, your player's name now appears over the pitch briefly after the pre-match intro and when you switch players, then fades. The ring at your player's feet and the player card in the corner show who you control. Desktop keeps the name above your player.
- **A clear rotate screen on phones.** Held upright, a phone now shows a full-screen *Turn your phone sideways* screen instead of a small pop-up that let the match carry on underneath. The match pauses while the phone is upright and resumes when you turn it back, unless you had paused it yourself. Tablets and desktops are never blocked.
- **The player card is readable on phones** (it was shrunk to 70%), and the scoreboard, player card and minimap keep clear of notches and rounded corners in landscape.

## [0.1.0] - 2026-11-15

The first public release is planned as **0.1.0 (public beta)**. It includes everything developed so far:

### Added
- **XI Nations Cup**, a fictional international tournament. Play Short (16 teams, quarter-finals) or Classic (32 teams, round of 16) with any national team: a seeded group draw, group tables with documented tie-breakers, a knockout bracket, penalty shootouts for level knockout matches (a game simplification: no extra time), and a trophy. Progress is saved after every match and included in saved-data export and import.
- **Two cup achievements:** *Into the Knockouts* and *Champions*.
- **Football rules engine.** Standard rules (11v11) and Arcade rules (3v3, 5v5).
  - An explicit restart state machine.
  - Throw-ins where the thrower can't move and must throw two-handed.
  - Opponent distances at restarts, and the second-touch offence.
  - No direct goals from throw-ins or indirect free kicks.
  - Offside (Standard).
  - Fouls judged from the challenge, with advantage, yellow and red cards, and sendings-off (Standard).
  - Defensive walls.
  - The five-second throw-in countdown (Standard, per the 2026/27 Laws), only for deliberate delay. Before that, the referee gives a hurry-up cue.
- **Match officials:** a referee who follows play and signals decisions, and assistant referees with flag signals (Standard). Decisions are also given in words and announced to screen readers.
- **Beginner difficulty.**
- **Contextual goal celebrations** (late winners, consolations, own goals): six normal scorer styles, plus big and subdued ones. Team-mates and the conceding team react in varied, unsynchronised ways. Reactions to near misses and saves.
- **Release tooling:** a CycloneDX SBOM (`npm run sbom`) and reproducible release validation (`npm run release:check`).
- **Play:** 3v3, 5v5 and 11v11 matches against the computer, with 54 national teams (flags and national colours only): every team of the 2022 and 2026 men's world championships. Also a penalty shootout, a practice pitch and an interactive tutorial.
- **Graphics:** Auto adapts resolution, effects, quality level and frame rate to the device, from 30 fps up to the display's refresh rate. It runs a short calibration, keeps monitoring, and the match never restarts. Manual presets remain available.
- **Controls:**
  - A first-launch "How would you like to play?" screen offering keyboard, keyboard and mouse, or controller. Touch is chosen automatically on touch devices.
  - Fully remappable keyboard, mouse and controller buttons.
  - Touch button size and a left-handed layout.
- **AI:** explainable, utility-based decisions, with a developer overlay showing the latest decision and its reasons (F3).
- **Women players and mixed teams.** A *Teams* setting draws mixed (the default), women's or men's squads. It's presentation only: every player has exactly the same abilities.
- **Records and achievements.** Local statistics (results, goals, clean sheets, personal bests, shootouts) and recent matches, plus ten achievements, all visible from the start, with no streaks, currencies or locked content. Everything is saved in your browser only.
- **Saved data controls** (*Settings → Saved data*): export a backup, import one (checked and confirmed first), reset your records, or reset everything.
- **How to Play** is now a quick start (move, pass, shoot) for the input method you use, with the full controls folded away.
- **Full time** lists each team's goals with the minute and scorer (own goals marked), and suggests a next step: the next difficulty after a win, a defending tip after a loss.
- **Learning guides** for the game loop, physics, Three.js, AI, rules and saved data, with beginner, intermediate and advanced exercises. Also coding standards and a scripts map for contributors.
- **Project:** EPL-2.0 licence, contribution guide, code of conduct, security policy, governance, GitHub issue forms, CI quality gates, Dependabot, and a learning guide.

### Changed
- **11v11 forwards give the ball carrier something to aim at.** While a team-mate carries the ball through midfield, forwards stay on the last defender's shoulder, onside, in the widest gap of the back line. In seeded AI matches (30 per level), 11v11 shots rose about 17% and goals about 20%.
- **A friendlier front door for contributors.** The README explains why the project exists and says openly that most of the code was written with AI assistance, with what that means for bugs and odd choices. CONTRIBUTING walks through a first pull request and what reviewers look for, with guidance for contributing with or without AI tools. The bug report form asks for what beginners can give. There's a new learning guide, [learning open source with Open Clutch XI](docs/learning/open-source.md), two new starter issues, a features page, and a GitHub setup guide for both repositories.
- **No personal branding in the game itself.** The creator portrait and the creator's website panel on the stadium boards have moved to the maintainer's own deployment. The About screen shows the creator's initials, the boards show a fictional sponsor instead, and any site can add up to three board panels and a portrait of its own with an optional `site-config.json`, without rebuilding.
- **Goalkeepers look ready.** In the set position they bend their knees and hold their hands low and in front, elbows bent, instead of standing straight-legged with their arms out to the sides.
- **The project no longer depends on a hosting platform.** `netlify.toml` is gone. The recommended security headers, caching and MIME types are now a platform-neutral policy (`hosting/headers.json`), tested in CI and applied by `npm run check:prod`. Merging to `main` deploys nothing, and contributors need no hosting account. The maintainer's own site is deployed separately, from approved releases (see [hosting](docs/development/hosting.md)).
- **Releases include a ready-to-host web archive.** `npm run release:package` builds a reproducible `open-clutch-xi-v<version>-web.tar.gz`, with its licence, notices, header policy and a manifest of file checksums, plus a source archive and `SHA256SUMS`. `release:check` verifies the archive is byte-for-byte reproducible.
- **Site metadata is host-neutral.** Released builds no longer hard-code a canonical URL. The title, description and link-preview tags sit in one marked block that a host can replace without rebuilding, or fill at build time with `SITE_URL` (`src/siteMeta.ts`).
- **Players lean into their running.** They tilt forward when bursting away, sit back when braking and bank into curved runs, following the simulated acceleration. Before, they ran bolt upright through every turn and stop.
- **11v11 attacking:** forwards and midfielders attack the near post, the penalty spot, the far post and the edge of the box when a team-mate has the ball near goal; wide players and crosses are used; edge-of-box shots are allowed; pass risk counts the most dangerous defenders only. In seeded AI matches, goals per minute roughly doubled on most levels.
- **New players start on Easy** (it was Medium). Returning players keep the difficulty they chose.
- **The tutorial is offered once, right after you choose how to play,** instead of at your first Kick Off. It's always available from the menu.
- The menu's *Controls* button is now *How to play*, and there's a new *Records* button.
- **A new logo, favicon and social preview.** The game's name is defined in one place (`src/brand.ts`). Saved settings carry over unchanged.
- **Saved settings are validated.** A hand-edited or damaged value falls back to its default instead of breaking the game. Unreadable saved data is kept as a recovery copy. The game keeps working, without saving, when the browser blocks storage.
- **Source headers** use the longer Eclipse-style EPL-2.0 notice, checked in CI.
- **AI passing** checks whether a defender reaches the reception point first, and adds risk when the passer is closely pressed.
- **AI clearances and restart long balls** aim for open space and never go towards their own goal.
- **AI shooting:** no more hopeless long-range shots.
- **AI crosses** lead the runner, and keepers claim high balls in their area.

### Fixed
- **Very slow devices could show a frame-rate target below 30 fps.** When a device couldn't keep up, the game mistook its own low frame rate for the screen's refresh rate (down to 24 Hz). It now keeps the last good measurement, or assumes 60 Hz, and the F3 overlay marks an assumed refresh. The frame-rate floor of 30 fps now holds and is reached.
- **Players' feet slid over the grass.** Walking players skated (legs too slow) and jogging players' feet slipped backwards (legs too fast). Leg tempo is now worked out from each running style's real stride length, so planted feet stay put.
- **The tutorial could leave you stuck.** After a goal the camera kept orbiting the scorer with the ball out of shot, because it only returned to play at a kick-off, which practice never has. Pressing Switch while carrying the ball handed it to an AI team-mate. The tutorial card's Retry, Skip, Restart and Exit buttons didn't respond to clicks. All three are fixed. When the ball is out of reach, the tutorial now says where it is and how to get it back, and returns it if it stays out of reach.
- **Touch players saw keyboard keys in the tutorial and hints,** and the skill-move lesson had no touch button. Instructions now name only controls your device has, and the skill lesson is left out on touch.
- **Most players looked bald.** Only one of the hairstyles was ever loaded, and the others were bound to the wrong bones, standing at the centre spot. Every hairstyle now appears, including a short cut modelled for the women's body.
- **Robotic celebration arms.** Arms used to lock straight towards points out of reach. Gestures now bend the elbows, blend in and out, involve the torso and head, and pump or clap in a natural rhythm (still under reduce motion).
- **White glare at the sides of the stadium in daylight.** The physically based sky drew near-white haze at and below the horizon, visible through the gaps between stands, and bright enough to bloom. The sky is now capped below the bloom threshold, and a hazy landscape replaces the haze below the horizon.
- **Glare and washed-out lighting.** Night advertising boards glowed with halos and daytime views had a milky veil, because bloom caught everything brighter than nearly-white. Only lamps and floodlight flares glow now, boards are dimmer, and daytime flares are gone.
- **Blurry player names.** The name above the controlled player is now sharp HTML text instead of a glowing, upscaled sprite.
- You could walk or run with the ball before taking a throw-in (and dribble at other restarts).
- The player's side used a weaker formation than the opponents in 3v3 and 5v5, which made every difficulty harder than intended.
- Keepers' hands didn't reach towards the ball: a shared scratch vector overwrote the target.
- Settings toggle switches had no visible keyboard focus.
- Own goals were attributed to the attacker who celebrated rather than to the player who put the ball in. That player now reacts with dismay and never celebrates.
- Adaptive quality never raised graphics quality again after a temporary slowdown.
- Very slow devices were not adapted because the frame time used was capped.
- Audio now also starts from `touchend` and `click` events, which older iOS Safari versions require. (Not yet verified on a real iOS device.)
- Mouse buttons couldn't be rebound.
- On small landscape phones, the menu logo was cut off and the full-time buttons were off-screen. Screens now scroll when they don't fit, and the full-time buttons stay visible. (Checked in phone emulation only.)

[Unreleased]: https://github.com/chrisguindon/open-clutch-xi/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/chrisguindon/open-clutch-xi/releases/tag/v0.1.1
[0.1.0]: https://github.com/chrisguindon/open-clutch-xi/releases/tag/v0.1.0
