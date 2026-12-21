# The player database

DLFC bundles one data file, `public/data/players.json` (about 5.6 MB, about 20,000 players). It is served with the game, loaded on first use by `src/game/rosterData.ts`, and cached by the service worker so it works offline.

## Format

`version: 2` with `attributes` (47 names), `positions` (15 labels), optional `fc` (club-game ratings) and `players`: one array per player, `[uid, name, country, league, club, position, attributes[47], positionRatings[15], flags[]]`. `src/sim/clubs.ts` (`parseRoster`) validates all of it and rejects anything else.

Rebuild it with `python scripts/build_roster.py` from the combined source CSV.

## Career ability

Career age, current ability (CA) and potential ability (PA) are generated for gameplay from the player ID and attribute-derived rating. Initial ages range from 16 to 38, and both ratings use a scale of 1 to 99. These generated fields are fictional game values. Potential is shown as a scouting range until the player is fully known.

## Rights

This is real-world data: real names, club names and attribute ratings. Such data can be covered by database rights, trademarks, publicity rights or the terms of wherever it was collected, and the EPL-2.0 licence of the code does **not** grant any of them. The repository owner decided to bundle it. Before you reuse, fork, redistribute or monetise it:

- check that you have the right to use the data you ship;
- remove `public/data/players.json` (and the build in `dist/`) to ship the game without real names; the game then needs a different file in the same format, for example one with fictional squads;
- do not add crests, kits, photos or other likenesses.

If you are a rights holder and want something removed, open an issue on the repository.
