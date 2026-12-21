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
 * Optional club logos. `data/logos.json` maps a club name to an image file under `data/logos/`;
 * when the file or an entry is missing, the generated badge is used. The game ships no logos:
 * see docs/governance/club-logos.md before adding any.
 */

const SAFE = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.(?:png|svg|webp|jpg)$/;

let map: Record<string, string> = {};
let pending: Promise<void> | undefined;

/** Keep only entries whose path is a plain relative image path (no `..`, no scheme, no query). */
export function cleanLogoMap(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!value || typeof value !== 'object') return out;
  for (const [name, path] of Object.entries(value as Record<string, unknown>))
    if (name.length <= 80 && typeof path === 'string' && SAFE.test(path)) out[name] = path;
  return out;
}

/** Load the logo list once; a missing or broken file just means no logos. */
export function loadLogos(url = 'data/logos.json'): Promise<void> {
  pending ??= fetch(url)
    .then((r) => (r.ok ? r.json() : {}))
    .then((j) => void (map = cleanLogoMap(j)))
    .catch(() => void (map = {}));
  return pending;
}

/** The URL of a club's logo, or undefined when it has none. */
export const logoFor = (name: string): string | undefined => (Object.hasOwn(map, name) ? 'data/logos/' + map[name] : undefined);

/** Replace the logo list (used by tests). */
export function setLogos(next: Record<string, string>): void {
  map = cleanLogoMap(next);
}
