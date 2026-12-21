# Career UI plan: a visual, club-game style career

## Why

Today the career is a dialog full of text: a line of status, a row of buttons, tables and lists. You read, press Play or Simulate, and nothing shows what happened. The goal is a career that is **visual first** and works like the club-management layer of console and mobile football games (Dream League Soccer is the reference for the feel): a home hub with big tiles, a squad you see on a pitch, player cards, a transfer market you browse, facilities you see being built, and a match flow with line-ups before and a result screen after.

## Ground rules

- **Original design, same conventions.** DLS is someone else's copyrighted game. We copy the *genre's* layout conventions (hub with tiles, card grids, pitch board, coin chip, result screen), not its art, icons, logos, names, wording or exact screens. Everything is drawn with our own CSS, SVG and generated shapes.
- **No real crests, kits or likenesses** (the rule in AGENTS.md stands). Club badges are generated from the club name and colours.
- **Game logic stays where it is.** `src/game/` (league, market, academy, youth, contracts, cups) is not rewritten. The new UI calls the same functions the text panel calls; `leaguePanel.ts` stays until the new screens replace it.
- **Landscape and touch first**, 44 px targets, then desktop. Reduced motion respected, decisions also shown as words, keyboard focus visible.
- Persist only through the existing saves; untrusted text is escaped.

## Screens

| # | Screen | What you see | Uses |
|---|---|---|---|
| 1 | **Career hub** | Full-screen stadium backdrop. Top bar: badge, club name, season and division, budget chip. A big **Next match** card (both badges, fixture 3 of 12, Play and Simulate). Tiles: Squad, Transfers, Staff, Academy, League, Inbox (with unread count), Jobs. | `league.ts`, `inbox.ts` |
| 2 | **Squad** | Your formation drawn on a pitch with **player cards** (rating, position, fitness ring, injury and ban icons). Tap two cards to swap; a bench strip underneath; tabs for list view, set-piece takers and approach. | `setFormation`, `setTaker`, `condition.ts` |
| 3 | **Transfers** | Card grid with filters (position, price, rating), a bid sheet, scouted rating shown as a range bar, loan and sell tabs, contracts and free agents as tabs. | `market.ts`, `scouting.ts`, `contracts.ts` |
| 4 | **Staff and facilities** | One illustrated card per department (physio, coach, academy, stadium, scout, assistant, training) with level pips, the cost and effect of the next level, and a **build progress bar** for the stadium. | `upgradeStaff`, `stadiumWork` |
| 5 | **Academy** | The U9 to U21 ladder as seven columns of small cards with potential stars (a range when scouting is weak), the regional youth rating, and a promote-to-first-team animation in the summer. | `youth.ts`, `regions.ts` |
| 6 | **League** | Table with form dots and promotion/relegation bands, fixture carousel, and visual brackets for cups, continental groups and the international tournament. | `league.ts`, `cups.ts`, `pyramid.ts` |
| 7 | **Match flow** | Before: a **line-up screen** (both teams on a pitch, formation, form). After: a **result screen** with score, scorers, stat bars, player ratings, table movement and the next fixture. Simulate plays a short animated scoreboard instead of silently updating. | `match.ts` result, `Result` |
| 8 | **Season end** | Final table, trophy or promotion/relegation moment, contract expiries, summer summary (growth, graduates, who left), then the new season. | `rollover` |
| 9 | **Inbox and jobs** | Message cards with icons and one-tap actions. | `inbox.ts`, `jobs.ts` |

## Building blocks (`src/ui/career/`)

A small kit every screen shares: design tokens (extend the existing CSS variables), `Tile`, `Card`, `PlayerCard`, `PitchBoard` (SVG pitch with draggable or tappable slots), `StatBar`, `Pips` (level dots), `RingMeter` (fitness), `CoinChip` (budget), `Badge` (generated club badge from name and colours), `KitIcon`, `Toast`, `Sheet` (bottom sheet for bids and confirmations), and `Carousel`. Each is a plain function returning an element, with an escaping helper for all text, so the screens stay small and testable.

## Phases

1. **Kit and hub.** Tokens, `Badge`, `Tile`, `Card`, `CoinChip`; the Career hub as a real screen (not a dialog) with the Next match card.
2. **Squad.** `PlayerCard`, `RingMeter`, `PitchBoard`; swapping, formation, takers, approach.
3. **Match flow.** Line-up screen, result screen, animated Simulate, replacing "play or simulate and nothing happens".
4. **Transfers.** Card grid, filters, bid sheet, scouting range bars, contracts and free agents.
5. **Staff, facilities and academy.** Department cards, build progress, the youth ladder.
6. **League and competitions.** Table, bracket visuals, season-end summary.
7. **Polish.** Transitions, sounds hooks, empty and error states, accessibility pass, phone performance, screenshots for the docs.
8. **Retire `leaguePanel.ts`** once nothing links to it; keep its tests' coverage by moving them to the new modules.

## How we check it

- Unit tests for each building block's output (escaping, states, counts) and for each screen's actions calling the right game function.
- Chrome screenshots of every screen at phone-landscape and desktop sizes with the real database, saved for review.
- A long-career run through the new UI actions (not only the model functions) to prove saves stay valid.
- The user plays it on an iPhone; their notes feed the next phase.

## Not in scope

DLS's actual artwork, icons, fonts, music or wording; online features, microtransactions and coin stores; real crests and kits.
