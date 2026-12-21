/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

/**
 * The bundled player database.
 *
 * Idea: the roster ships with the game as `data/players.json` (built by `scripts/build_roster.py`)
 * and is fetched once, on first use, then kept in memory. The service worker caches it with the rest
 * of the build, so it also loads offline. One shared {@link RosterStore} serves the squad browser,
 * the career screen and the national-league previews. Nothing here touches the simulation.
 *
 * Read next: {@link loadRoster}.
 */

import { RosterStore, type Roster } from '../sim/clubs';

/** The shared store: every screen reads the same parsed roster. */
export const rosterStore = new RosterStore();

let pending: Promise<Roster> | undefined;

/** The roster once loaded, else undefined. */
export const rosterNow = (): Roster | undefined => rosterStore.current;

/** Where the bundled file lives, relative to the page (the build uses a relative base). */
export const ROSTER_URL = 'data/players.json';

/**
 * Load the bundled roster (once). Concurrent callers share one request; a failure clears the
 * request so the next call retries.
 */
export function loadRoster(url: string = ROSTER_URL): Promise<Roster> {
  if (rosterStore.current) return Promise.resolve(rosterStore.current);
  pending ??= (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw Error('The player database could not be loaded (' + res.status + ').');
      rosterStore.load(await res.text());
      return rosterStore.current!;
    } catch (e) {
      pending = undefined;
      throw e;
    }
  })();
  return pending;
}
