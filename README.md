# DLFC

**A free, open-source 3D football game for the browser, with real squads and a club career. Play it at <https://al3x-p3trov.github.io/DLFC/>.**

DLFC is built on top of [**Open Clutch XI**](https://github.com/chrisguindon/open-clutch-xi) by [Christopher Guindon](https://www.chrisguindon.com/about/): the football simulation, physics, AI, rendering and most of the engine come from that project. Thank you to Christopher for the amazing work and for sharing it openly. Powered by Open Clutch XI.

Source: <https://github.com/al3x-p3trov/DLFC> · Original: <https://github.com/chrisguindon/open-clutch-xi> · Licence: [EPL-2.0](LICENSE)

## What is in the game

The menu has four entries:

- **Play**: Kick Off (5v5 or 11v11, against the computer), the **XI Nations Cup** (groups, knockouts, a trophy), **Penalty shootout**, **Practice**, **Tutorial**, **Squads** (browse every club and player), Teams & options, and Records.
- **Career**: pick any club from the bundled database and run it season by season:
  - a full league season with double round-robin fixtures, results, tables, promotion and relegation across the country’s divisions;
  - fitness, injuries and suspensions;
  - transfers, loans and a budget, plus staff: physio, coach, academy, stadium, scout, assistant manager and training facilities;
  - contracts, renewals, free agents and contract-based wages;
  - an academy of age-group teams from U9 to U21 (bigger clubs run more of them), shaped by a regional youth rating;
  - formations, set-piece takers and a match approach (defensive, balanced, attacking);
  - manager jobs and an inbox of messages;
- **Settings**: game, graphics, audio, controls and saved data, plus **How to play**.
- **About**: credits and links to both repositories.

The league, cup and international tournament models are tested separately while the career season is being expanded.

It works with a keyboard, a controller or a touch screen (with a Sprint / Skill button: hold to sprint, tap for a skill move).

## The player database

The game ships with a database of about 20,000 players in about 400 clubs across the top European leagues and Bulgaria (`public/data/players.json`). It loads the first time you open Squads or Career, and the offline cache keeps it for later. It is built by [`scripts/build_roster.py`](scripts/build_roster.py); the format is described in [the player database](docs/governance/player-database.md).

> **Rights note.** The database holds real player and club names with ratings. Real names, ratings and club names can be protected by rights that this repository does not grant. See [the player database](docs/governance/player-database.md) before you reuse, fork or redistribute it. Real crests, kits and likenesses are not included.

## Play locally

You need [Node.js](https://nodejs.org) 22 or later and a browser with WebGL2.

```bash
git clone https://github.com/al3x-p3trov/DLFC.git
cd DLFC
npm ci
npm run dev        # then open http://localhost:5173
```

```bash
npm test           # unit, simulation and scenario tests
npm run build      # a static production build in dist/ that any web server can host
```

The game is a static web app with no backend and no account. It is published to GitHub Pages from the `gh-pages` branch.

## Credits

- **Open Clutch XI** by Christopher Guindon, the original game this is built on: <https://github.com/chrisguindon/open-clutch-xi>
- 3D characters and animations by **Quaternius** (CC0); turf textures from **ambientCG** (CC0); sounds from **Freesound** contributors (CC0); flags from **flag-icons** (MIT); the **Inter** typeface (SIL OFL); the **three.js** library (MIT). Sources and licences: [third-party assets](docs/governance/third-party-assets.md) and [NOTICE.md](NOTICE.md).

DLFC is a personal project, not affiliated with or endorsed by the Eclipse Foundation, Christopher Guindon's own hosted game, or any club, league or player.

## Contributing and documentation

[CONTRIBUTING.md](CONTRIBUTING.md) explains branches, commits and pull requests. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). Documentation starts at the [documentation index](docs/README.md); the [changelog](CHANGELOG.md) and [checklist](CHECKLIST.md) track what is built and what is left.

## Copyright and license

Copyright 2026 Christopher Guindon (Open Clutch XI) and DLFC contributors. Code released under the [Eclipse Public License Version 2.0 (EPL-2.0)](LICENSE).
