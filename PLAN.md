# Dream FC V2 development plan

## 1. Preserve the playing experience

Start from Open Clutch XI 0.1.1 at 9760ac9 on branch dreamfc-v2. Keep the upstream EPL-2.0 license, notices and credit. The Godot project in Downloads/dls remains a design reference. Port career rules as tested TypeScript modules. Keep the existing national-team modes available for comparison.

Run npm.cmd run build and then python -m http.server 8771 --bind 127.0.0.1 --directory dist from this folder. Open http://127.0.0.1:8771/. Compare with the clean build on port 8770 while it is running.

## 2. Establish the player database

Run python scripts/build_roster.py after replacing the combined CSV, then copy the result to public/data/players.json. The game loads it automatically (Squads, Career). The repository owner chose to bundle the real-name database; the rights note is in docs/governance/player-database.md.

Retain FM player IDs, 47 technical, physical, mental and goalkeeper attributes and one highest-rated position for the preview. Next preserve all position ratings, stable team IDs, loans and reserve affiliations. Audit short squads before selection. Review FC candidate matches by identity before using overall and six category ratings. Keep unconfirmed links separate.

## 3. First playable club fixture

Select two squads in the existing menu. Build legal lineups for the selected format, reserve a goalkeeper, prevent duplicate IDs and explain missing positions. Feed names and roles into the simulation, HUD, commentary and results. First use existing balance. Then calibrate FM attributes against the original match, one behavior at a time. Verify 11-a-side support and substitutions before league play.

Compare keeper catches, dives, handling, assisted passing, headers, emergency clearances, switching, running and contact animations in repeated scenarios. Preserve responsive touch controls. Test on iPhone 16 landscape and record performance, safe areas and battery impact.

## 4. First saved season

Start with four fictional clubs and a six-round home and away calendar. Use one match engine for play, simulation and holiday. Persist fixture IDs, seed, lineups, events and player statistics. Apply results once. Verify 12 unique fixtures, points, goal difference, reload mid-season, season rollover and backup restore. Version IndexedDB saves separately from upstream settings. Test offline launch from the iPhone home screen.

## 5. Expand the career

Cover England, Italy, Spain, Germany, France, Portugal, Belgium, Netherlands, Turkey, Greece and Bulgaria. Validate the first two tiers against source data and generate tiers three and four. Verify promotion, relegation, registration, cup and continental rules separately for each country.

Build tactics, fitness, suspensions, injuries, contracts, finances, staff, scouting, transfers, loans, inbox and manager jobs. Add nation youth ratings, U9 through U21 development, facilities and stadium construction. Finish with international competitions, long-save simulations, accessibility and performance testing.

## 6. A visual career, many screens

The career is currently text panels. Rebuild it as a hub with panels that each open their own screen: Career entry, a short loading screen, then the hub, with Market, Club (Finances, Academy, Stadium, Staff, Inbox, Team management), Competitions and Manager as sub-screens, plus a line-up screen before and a result screen after every match. Original design in the conventions of the genre (Dream League Soccer is the feel reference); no borrowed art, names or wording. This is also where every feature from the original Dream FC plan lands, not only what is built so far. The plan, the navigation tree and the feature map are in docs/development/career-ui-plan.md; the unbuilt features are section 7 of CHECKLIST.md.

## 7. Career revamp

The manager's second brief (full leagues with a calendar, background matches, a hub copied from the reference layout, searchable world transfer market, ages and potentials, realistic prices, weekly training, a larger academy, staff hiring and firing, ledger and stadium builder) is planned in docs/development/career-revamp-plan.md and ticked off in CHECKLIST.md section 8.

Work through CHECKLIST.md in order. Record Complete after verification. Keep failures open with a reproducible test.
