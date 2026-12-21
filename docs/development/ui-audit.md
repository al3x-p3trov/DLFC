# UI audit

`npm run test:ui-audit` (after `npm run build`) boots the built game in headless Chrome, starts a career, and walks every career screen from the hub (every tile, three levels deep). On each screen it records layout findings and presses the first few buttons, watching the console. It writes `ui-audit/report-<width>x<height>.json`.

Options: `--width 390 --height 844` for a phone, `--screens 60` to cap the crawl, `--buttons 4` for how many buttons to press per screen (0 for none), `--shots` for screenshots, `--url` to test a running server.

It checks: horizontal overflow, controls outside the screen (tables inside `.scroll-x` are allowed to scroll), unlabelled controls, tap targets under 36 px, clipped text, empty screens, console and page errors.

## Last run (1280×800 desktop, 390×844 phone)

48 screens, 192 buttons pressed. No page errors, no crashes, no empty screens.

| Finding | Where | Verdict |
| --- | --- | --- |
| Grounds "Build here" buttons ran off the right edge on a phone | Grounds | Fixed (grid columns can shrink, smaller button text) |
| Console: one 404 and one failed resource on load | Every page | Open: find the missing file (likely an optional asset or the service worker's first fetch) |
| "Back" and "Home" are 54×30 and 60×30 px | Every screen | Easy win: raise to 40 px high on touch screens |
| Credits links ("Open Clutch XI", "Christopher Guindon") are 16 px high | Footer | Easy win: pad the links |
| Squad and Your players table rows are 29 px high | Squad, Stats | Easy win: 40 px rows on touch screens |

## Where the UI and visuals can improve easily

1. **Touch sizes.** One CSS rule (`@media (pointer: coarse)` with `min-height: 40px` on `.btn`, `select`, table rows, and the top-bar buttons) clears every small-target finding.
2. **Club crests.** Every club is a coloured shield with one letter. Two-letter short names, a second colour band, or simple generated patterns (stripes, hoops, sash) would make clubs recognisable at a glance with no licensed art.
3. **Tiles.** The hub tiles use thin line icons at one size. Filled icons in the section colour, plus a live badge (unread mail, injured players, expiring contracts, window closing) would make them informative.
4. **Match-day card.** The hub card is centred on the fixture but the crests are small. Larger crests, the form guide (last five results) and the opponent's league position make the next game feel important.
5. **Player cards.** Squad and transfer lists are plain tables. A compact card with face, position colour, overall as a coloured badge (green, amber, red by band), and a small potential arrow adds clarity without extra screens.
6. **Faces.** Players have no portraits. Generated faces (skin tone, hair, kit colour from the seed) on player screens and the line-up would lift the whole game.
7. **Empty and early states.** Screens with nothing to show (Inbox, Trophy room, Records on day one) can show a short line saying what will appear and when.
8. **Numbers.** Wages, fees and budgets use the same weight and colour. Colour gains green and losses red everywhere (the ledger already does) and right-align money columns.
9. **Transitions.** Screens swap instantly. A 120 ms fade or slide would make the career feel like an app (respect `prefers-reduced-motion`).
10. **Pitch editor.** The tactics screen is a list of selects. A pitch diagram with draggable player discs (tap to swap) matches the Dream League feel and is the biggest visual upgrade.
11. **Loading screen.** Works and looks good. A tip line under the bar would use the wait.
12. **Sound.** Menu clicks and a short whistle on kick-off add feel at almost no cost.

Not covered by this audit: the 3D match itself, touch controls, and the four iPhone playtest items, which need real hardware.
