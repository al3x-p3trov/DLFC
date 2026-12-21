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
 * Pictures for the club screens, drawn as inline SVG: the stadium from above with its four stands,
 * the grounds around it, and the trophy shelf. They carry no club logos or real kits; colours come from
 * the club's own colour.
 */

import type { FacilityKind } from '../../game/market';
import type { Honour } from '../../game/clubLife';
import { esc } from './kit';

/** How a stand is drawn: seats built, seats planned (building work), and whether it is selected. */
export interface StandView {
  built: number;
  planned: number;
}

const MAX_LEVEL = 3;

/** Stadium from above: pitch in the middle, four stands that grow with each extension. */
export function stadiumSvg(
  stands: Record<'main' | 'north' | 'south' | 'east', StandView>,
  colour: string,
  selected: string | null,
  name: string,
  attrs: (key: 'main' | 'north' | 'south' | 'east') => string,
): string {
  const depth = (v: StandView) => 26 + (v.built / MAX_LEVEL) * 38;
  const main = depth(stands.main),
    north = depth(stands.north),
    south = depth(stands.south),
    east = depth(stands.east);
  const W = 520,
    H = 340,
    px = 130,
    py = 92,
    pw = 260,
    ph = 156;
  const rows = (x: number, y: number, w: number, h: number, horizontal: boolean, level: number) => {
    const lines = Math.max(3, Math.round((horizontal ? h : w) / 7));
    let out = '';
    for (let i = 1; i < lines; i++)
      out += horizontal
        ? `<line x1="${x + 3}" x2="${x + w - 3}" y1="${y + (i * h) / lines}" y2="${y + (i * h) / lines}" stroke="rgba(0,0,0,.28)" stroke-width="1"/>`
        : `<line y1="${y + 3}" y2="${y + h - 3}" x1="${x + (i * w) / lines}" x2="${x + (i * w) / lines}" stroke="rgba(0,0,0,.28)" stroke-width="1"/>`;
    if (level >= 2) out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#ffd166" stroke-width="1.5" opacity=".6"/>`;
    return out;
  };
  const stand = (key: 'main' | 'north' | 'south' | 'east', x: number, y: number, w: number, h: number, horizontal: boolean, label: string) => {
    const v = stands[key];
    const working = v.planned > v.built;
    const sel = selected === key;
    return `<g class="stand${sel ? ' sel' : ''}" ${attrs(key)} aria-label="${esc(label)}">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${colour}" stroke="${sel ? '#fff' : 'rgba(255,255,255,.35)'}" stroke-width="${sel ? 3 : 1.5}"/>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="rgba(255,255,255,.12)"/>
      ${rows(x, y, w, h, horizontal, v.built)}
      ${working ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="url(#hazard)" opacity=".75"/><text x="${x + w / 2}" y="${y + h / 2 + 5}" text-anchor="middle" font-size="18">🏗️</text>` : ''}
      <text x="${x + w / 2}" y="${y + h / 2 + (working ? 24 : 5)}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${esc(label)}</text>
    </g>`;
  };
  return `<svg class="scene stadium-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(name)} from above">
    <defs>
      <pattern id="hazard" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="14" fill="#facc15"/><rect x="7" width="7" height="14" fill="#1f2937"/></pattern>
      <pattern id="turf" width="26" height="26" patternUnits="userSpaceOnUse"><rect width="13" height="26" fill="#2f8f46"/><rect x="13" width="13" height="26" fill="#37a050"/></pattern>
    </defs>
    <rect width="${W}" height="${H}" rx="14" fill="#223a2b"/>
    <rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="url(#turf)" stroke="#fff" stroke-width="2"/>
    <line x1="${px + pw / 2}" x2="${px + pw / 2}" y1="${py}" y2="${py + ph}" stroke="#fff" stroke-width="2"/>
    <circle cx="${px + pw / 2}" cy="${py + ph / 2}" r="26" fill="none" stroke="#fff" stroke-width="2"/>
    <rect x="${px}" y="${py + ph / 2 - 36}" width="38" height="72" fill="none" stroke="#fff" stroke-width="2"/>
    <rect x="${px + pw - 38}" y="${py + ph / 2 - 36}" width="38" height="72" fill="none" stroke="#fff" stroke-width="2"/>
    ${stand('north', px - 6, py - 6 - north, pw + 12, north, true, 'North stand')}
    ${stand('main', px - 6, py + ph + 6, pw + 12, main, true, 'Main stand')}
    ${stand('east', px + pw + 6, py - 6 - north, east, ph + 12 + north + main, false, 'East')}
    ${stand('south', px - 6 - south, py - 6 - north, south, ph + 12 + north + main, false, 'West')}
  </svg>`;
}

const FACILITY_ART: Record<FacilityKind, (x: number, y: number) => string> = {
  shop: (x, y) =>
    `<rect x="${x + 8}" y="${y + 22}" width="44" height="26" fill="#f4e1b8"/><path d="M${x + 4} ${y + 22}h52l-6-12h-40z" fill="#e11d48"/><rect x="${x + 25}" y="${y + 32}" width="12" height="16" fill="#7c4a1d"/><rect x="${x + 12}" y="${y + 29}" width="9" height="9" fill="#93c5fd"/>`,
  cafe: (x, y) =>
    `<rect x="${x + 8}" y="${y + 24}" width="44" height="24" fill="#fde68a"/><path d="M${x + 4} ${y + 24}h52l-5-10h-42z" fill="#16a34a"/><circle cx="${x + 30}" cy="${y + 36}" r="7" fill="#fff"/><path d="M${x + 26} ${y + 33}h8v6h-8z" fill="#92400e"/>`,
  carpark: (x, y) =>
    `<rect x="${x + 4}" y="${y + 12}" width="52" height="38" fill="#4b5563"/>${[0, 1, 2, 3].map((i) => `<line x1="${x + 10 + i * 12}" x2="${x + 10 + i * 12}" y1="${y + 16}" y2="${y + 30}" stroke="#fff" stroke-width="1.5"/>`).join('')}<rect x="${x + 12}" y="${y + 34}" width="14" height="8" rx="2" fill="#f87171"/><rect x="${x + 32}" y="${y + 34}" width="14" height="8" rx="2" fill="#60a5fa"/>`,
  hotel: (x, y) =>
    `<rect x="${x + 12}" y="${y + 6}" width="36" height="44" fill="#cbd5e1"/>${[0, 1, 2, 3].flatMap((r) => [0, 1, 2].map((c) => `<rect x="${x + 17 + c * 10}" y="${y + 11 + r * 9}" width="6" height="5" fill="${(r + c) % 2 ? '#fde68a' : '#475569'}"/>`)).join('')}<rect x="${x + 25}" y="${y + 40}" width="10" height="10" fill="#7c4a1d"/>`,
  museum: (x, y) =>
    `<path d="M${x + 4} ${y + 22}l26-14 26 14z" fill="#a8a29e"/>${[0, 1, 2, 3].map((i) => `<rect x="${x + 9 + i * 12}" y="${y + 24}" width="6" height="22" fill="#e7e5e4"/>`).join('')}<rect x="${x + 4}" y="${y + 46}" width="52" height="5" fill="#78716c"/>`,
  pitch: (x, y) =>
    `<rect x="${x + 5}" y="${y + 12}" width="50" height="36" fill="#2f8f46" stroke="#fff" stroke-width="1.5"/><line x1="${x + 30}" x2="${x + 30}" y1="${y + 12}" y2="${y + 48}" stroke="#fff" stroke-width="1.5"/><circle cx="${x + 30}" cy="${y + 30}" r="7" fill="none" stroke="#fff" stroke-width="1.5"/>`,
};

/** One disc on the tactics pitch. */
export interface PitchDisc {
  name: string;
  ovr: number;
  role: string;
  /** Slot role, shown when the player is out of position. */
  off: boolean;
}

/** The starting eleven on a vertical pitch: tap a disc to select it, then tap another disc or a reserve to swap. */
export function tacticsSvg(discs: PitchDisc[], slots: { fx: number; fz: number }[], selected: number | null, attrs: (slot: number) => string): string {
  const W = 340,
    H = 440;
  const reach = Math.max(0.5, ...slots.map((q) => q.fx + 1)) + 0.1;
  const dots = discs
    .map((d, i) => {
      const x = W / 2 + slots[i].fz * (W / 2 - 34);
      const y = H - 34 - ((slots[i].fx + 1) / reach) * (H - 84);
      const last = d.name.split(' ').slice(-1)[0].slice(0, 10);
      const sel = selected === i;
      return `<g class="disc${sel ? ' sel' : ''}${d.off ? ' off' : ''}" ${attrs(i)} aria-label="${esc(d.name)}, ${esc(d.role)}${d.off ? ', out of position' : ''}">
        <circle cx="${x}" cy="${y}" r="21" fill="${d.off ? '#b91c1c' : '#1d4ed8'}" stroke="${sel ? '#facc15' : '#fff'}" stroke-width="${sel ? 4 : 2}"/>
        <text x="${x}" y="${y + 5}" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">${d.ovr}</text>
        <text x="${x}" y="${y + 38}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff" stroke="#0b1b10" stroke-width="3" paint-order="stroke">${esc(last)}</text>
        ${d.off ? `<text x="${x + 17}" y="${y - 13}" text-anchor="middle" font-size="16" font-weight="900" fill="#facc15">!</text>` : ''}
      </g>`;
    })
    .join('');
  return `<svg class="scene tactics-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Starting eleven">
    <defs><pattern id="tturf" width="340" height="44" patternUnits="userSpaceOnUse"><rect width="340" height="22" fill="#2f8f46"/><rect y="22" width="340" height="22" fill="#37a050"/></pattern></defs>
    <rect width="${W}" height="${H}" rx="14" fill="url(#tturf)"/>
    <rect x="12" y="12" width="${W - 24}" height="${H - 24}" fill="none" stroke="#fff" stroke-width="2"/>
    <line x1="12" x2="${W - 12}" y1="${H / 2}" y2="${H / 2}" stroke="#fff" stroke-width="2"/>
    <circle cx="${W / 2}" cy="${H / 2}" r="36" fill="none" stroke="#fff" stroke-width="2"/>
    <rect x="${W / 2 - 80}" y="${H - 12 - 70}" width="160" height="70" fill="none" stroke="#fff" stroke-width="2"/>
    <rect x="${W / 2 - 80}" y="12" width="160" height="70" fill="none" stroke="#fff" stroke-width="2"/>
    ${dots}
  </svg>`;
}

/** A small picture of one facility, for the build palette. */
export function facilityIcon(kind: FacilityKind, size = 44): string {
  return `<svg viewBox="0 0 60 60" width="${size}" height="${size}" aria-hidden="true">${FACILITY_ART[kind](0, 0)}</svg>`;
}

/** Site plan: the stadium in the middle and twelve plots around it, built ones drawn as buildings. */
export function groundsSvg(built: Map<number, FacilityKind>, colour: string, attrs: ((plot: number) => string) | null): string {
  const W = 520,
    H = 340,
    cell = 60;
  // 12 plots around a central stadium: 4 across the top, 4 across the bottom, 2 each side.
  const spots: [number, number][] = [];
  for (let i = 0; i < 4; i++) spots.push([76 + i * 104, 14]);
  for (let i = 0; i < 4; i++) spots.push([76 + i * 104, 266]);
  for (let i = 0; i < 2; i++) spots.push([6, 100 + i * 80]);
  for (let i = 0; i < 2; i++) spots.push([454, 100 + i * 80]);
  const plots = spots
    .map(([x, y], plot) => {
      const kind = built.get(plot);
      return `<g class="plot-svg${kind ? ' built' : ' free'}" ${!kind && attrs ? attrs(plot) + ' aria-label="Build on plot ' + (plot + 1) + '"' : ''}>
        <rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="8" fill="${kind ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.04)'}" stroke="${kind ? '#16a34a' : 'rgba(255,255,255,.35)'}" stroke-dasharray="${kind ? '0' : '5 4'}" stroke-width="1.5"/>
        ${kind ? FACILITY_ART[kind](x, y) : `<text x="${x + cell / 2}" y="${y + cell / 2 + 8}" text-anchor="middle" font-size="26" fill="rgba(255,255,255,.5)">+</text>`}
      </g>`;
    })
    .join('');
  return `<svg class="scene grounds-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Club grounds">
    <rect width="${W}" height="${H}" rx="14" fill="#2c4a33"/>
    <path d="M0 ${H / 2}H${W}M${W / 2} 0V${H}" stroke="#7b8a7f" stroke-width="14" opacity=".35"/>
    <ellipse cx="${W / 2}" cy="${H / 2}" rx="150" ry="74" fill="${colour}" stroke="rgba(255,255,255,.5)" stroke-width="3"/>
    <ellipse cx="${W / 2}" cy="${H / 2}" rx="116" ry="52" fill="#2f8f46" stroke="#fff" stroke-width="2"/>
    <line x1="${W / 2}" x2="${W / 2}" y1="${H / 2 - 52}" y2="${H / 2 + 52}" stroke="#fff" stroke-width="2"/>
    ${plots}
  </svg>`;
}

/** Trophy shelf: a gold cup for each league title, a silver for second, bronze medals for third, one place per season. */
export function trophyShelfSvg(honours: Honour[]): string {
  const shown = honours.slice(-24);
  const perShelf = 8;
  const shelves = Math.max(2, Math.ceil(shown.length / perShelf));
  const W = 520,
    H = 40 + shelves * 92;
  const item = (h: Honour, x: number, y: number) => {
    const gold = h.finish === 0,
      silver = h.finish === 1,
      bronze = h.finish === 2;
    const fill = gold ? '#facc15' : silver ? '#cbd5e1' : bronze ? '#d97706' : '#475569';
    const art =
      gold || silver
        ? `<path d="M${x - 14} ${y - 36}h28v14c0 10-6 17-14 17s-14-7-14-17z" fill="${fill}"/><path d="M${x - 14} ${y - 32}h-8c0 10 4 14 10 15M${x + 14} ${y - 32}h8c0 10-4 14-10 15" fill="none" stroke="${fill}" stroke-width="3"/><rect x="${x - 3}" y="${y - 6}" width="6" height="8" fill="${fill}"/><rect x="${x - 12}" y="${y + 1}" width="24" height="6" rx="2" fill="${fill}"/>`
        : `<circle cx="${x}" cy="${y - 14}" r="12" fill="${fill}"/><path d="M${x - 6} ${y - 36}l6 14 6-14z" fill="#1d4ed8"/>`;
    return `<g>${art}<text x="${x}" y="${y + 22}" text-anchor="middle" font-size="10" fill="#cbd5e1">${h.year}</text></g>`;
  };
  let out = '';
  for (let s = 0; s < shelves; s++) {
    const y = 78 + s * 92;
    out += `<rect x="16" y="${y + 8}" width="${W - 32}" height="8" rx="3" fill="#7c4a1d"/>`;
    shown.slice(s * perShelf, (s + 1) * perShelf).forEach((h, i) => (out += item(h, 56 + i * 58, y)));
  }
  return `<svg class="scene trophy-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trophy shelf">
    <rect width="${W}" height="${H}" rx="14" fill="#241a12"/>
    <rect x="8" y="8" width="${W - 16}" height="${H - 16}" rx="10" fill="#33261a"/>
    ${out}
    ${shown.length ? '' : `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#a8a29e" font-size="14">Win something to fill the shelf</text>`}
  </svg>`;
}
