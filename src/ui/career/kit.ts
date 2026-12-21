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
 * Building blocks shared by every career screen: text escaping, a generated club badge, money and
 * rating formatting, and `Page`, which renders one screen's HTML and wires its buttons and selects.
 */

import type { Season } from '../../game/league';
import { icon } from '../icons';
import { logoFor } from '../logos';

/** Escape text for HTML: every name from a save, a backup or the player database goes through this. */
export function esc(text: unknown): string {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Game money in thousands, for display. */
export const money = (k: number): string => {
  const a = Math.abs(k);
  const sign = k < 0 ? '-' : '';
  if (a >= 1_000_000) return sign + (a / 1_000_000).toLocaleString('en', { maximumFractionDigits: 2 }) + 'bn';
  if (a >= 1000) return sign + (a / 1000).toLocaleString('en', { maximumFractionDigits: 2 }) + 'm';
  return sign + a.toLocaleString('en', { maximumFractionDigits: 1 }) + 'k';
};

/** A club badge drawn from the club's name (no real crests): a shield with a colour and initials. */
export function badge(name: string, size = 44): string {
  const logo = logoFor(name);
  if (logo) return `<img class="badge logo" src="${esc(logo)}" width="${size}" height="${size}" alt="${esc(name)} logo" loading="lazy" decoding="async">`;
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return `<svg class="badge" width="${size}" height="${Math.round(size * 1.15)}" viewBox="0 0 40 46" role="img" aria-label="${esc(name)} badge"><path d="M20 2 37 8v16c0 11-9 18-17 21C12 42 3 35 3 24V8Z" fill="hsl(${hue} 55% 36%)" stroke="hsl(${(hue + 40) % 360} 70% 72%)" stroke-width="2"/><text x="20" y="28" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">${esc(initials)}</text></svg>`;
}

/** A colour for a club, the same one its badge uses. */
export function clubColour(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 55% 36%)`;
}

/** A row of filled and empty dots: a department level out of its maximum. */
export function pips(level: number, max: number): string {
  return `<span class="pips" role="img" aria-label="Level ${level} of ${max}">${Array.from({ length: max }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('')}</span>`;
}

/** A small ring showing a 0 to 100 value (match fitness). */
export function ring(value: number, label = ''): string {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const tone = v >= 80 ? 'good' : v >= 55 ? 'mid' : 'low';
  return `<span class="ring ${tone}" style="--v:${v}" role="img" aria-label="${esc(label)} ${v} percent"><b>${v}</b></span>`;
}

/** A horizontal bar for a 0 to 100 value. */
export const bar = (value: number, tone = ''): string =>
  `<span class="bar ${tone}" role="img" aria-label="${Math.round(value)} percent"><i style="width:${Math.max(0, Math.min(100, value))}%"></i></span>`;

/** Position colour group for a role label, used to tint player cards. */
export function roleGroup(role: string): 'gk' | 'def' | 'mid' | 'att' {
  if (role === 'GK' || role === 'Goalkeeper') return 'gk';
  if (/^(SW|DL|DC|DR|DEF|Defender|WB)/.test(role)) return 'def';
  if (/^(FWD|Forward|AM|ST)/.test(role)) return 'att';
  return 'mid';
}

/** One screen under construction: it renders HTML and keeps the click and change handlers it generated. */
export class Page {
  private readonly acts = new Map<string, () => void>();
  private readonly picks = new Map<string, (value: string) => void>();
  private n = 0;

  /** A button; `cls` adds classes (for example `primary`); a disabled button never fires. */
  btn(label: string, fn: () => void, cls = '', disabled = false): string {
    const k = 'a' + this.n++;
    this.acts.set(k, fn);
    return `<button class="btn ${cls}" data-k="${k}"${disabled ? ' disabled' : ''}>${esc(label)}</button>`;
  }

  /** A big tile that opens another screen. */
  tile(title: string, text: string, fn: () => void, extra = ''): string {
    const k = 'a' + this.n++;
    this.acts.set(k, fn);
    return `<button class="tile" data-k="${k}" title="${esc(text)}"><span class="ti">${icon(title, 30)}</span><span class="tile-title">${esc(title)}</span><span class="tile-text">${esc(text)}</span>${extra}</button>`;
  }

  /** A drop-down; `fn` gets the chosen value. */
  select(label: string, options: [value: string, text: string][], value: string, fn: (value: string) => void): string {
    const k = 's' + this.n++;
    this.picks.set(k, fn);
    return `<label class="pick"><span>${esc(label)}</span><select data-s="${k}">${options.map(([v, t]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  }

  /** Attributes that make a non-button element (a card) behave like a button that runs `fn`. */
  open(fn: () => void): string {
    const k = 'a' + this.n++;
    this.acts.set(k, fn);
    return `data-k="${k}" tabindex="0" role="button"`;
  }

  /** Put the HTML in `box` and listen for its buttons and selects. */
  mount(box: HTMLElement, html: string): void {
    box.innerHTML = html;
    box.onclick = (e) => {
      const t = (e.target as Element).closest<HTMLButtonElement>('[data-k]');
      if (t && !t.disabled) this.acts.get(t.dataset.k!)?.();
    };
    box.onkeydown = (e) => {
      const t = e.target as HTMLElement;
      if ((e.key === 'Enter' || e.key === ' ') && t.dataset.k && t.tagName !== 'BUTTON') {
        e.preventDefault();
        this.acts.get(t.dataset.k)?.();
      }
    };
    box.onchange = (e) => {
      const t = e.target as HTMLSelectElement;
      if (t.dataset.s) this.picks.get(t.dataset.s)?.(t.value);
    };
  }
}

/** Form of the managed club as W, D, L letters over its last matches, oldest first. */
export function formOf(s: Season, side: number, schedule: readonly (readonly number[])[], last = 5): ('W' | 'D' | 'L')[] {
  const out: ('W' | 'D' | 'L')[] = [];
  for (const r of s.log) {
    const at = schedule[r.index].indexOf(side);
    if (at < 0) continue;
    const a = r.score[at],
      b = r.score[1 - at];
    out.push(a > b ? 'W' : a === b ? 'D' : 'L');
  }
  return out.slice(-last);
}
