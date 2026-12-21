/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

// UI audit: boots the built game in headless Chrome, starts a career, then walks every career screen
// (every tile), presses every button on each screen, and records what it finds: console errors,
// page errors, horizontal overflow, small tap targets, unlabelled controls, empty screens and
// text that is clipped. Run `npm run build` first. Output: ui-audit/report.json and screenshots.
//
// Usage: node scripts/ui-audit.mjs [--url http://127.0.0.1:8772/] [--width 1280 --height 800] [--shots]
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { findChrome } from './lib/chrome.mjs';

const args = process.argv.slice(2);
const arg = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const W = Number(arg('--width', 1280)),
  H = Number(arg('--height', 800));
const SHOTS = args.includes('--shots');
const OUT = arg('--out', 'ui-audit');
mkdirSync(OUT, { recursive: true });

// Serve dist/ unless a URL is given.
let url = arg('--url', null);
let server;
if (!url) {
  const types = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
    '.mp3': 'audio/mpeg',
    '.webmanifest': 'application/manifest+json',
  };
  server = createServer(async (req, res) => {
    const p = decodeURIComponent((req.url ?? '/').split('?')[0]);
    try {
      const file = join('dist', p.endsWith('/') ? p + 'index.html' : p);
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  }).listen(5198, '127.0.0.1');
  url = 'http://127.0.0.1:5198/';
}

const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${W},${H}`],
  defaultViewport: { width: W, height: H },
  protocolTimeout: 120000,
});
const page = await browser.newPage();
const consoleErrors = [];
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
page.on('pageerror', (e) => consoleErrors.push('PAGE ERROR: ' + e.message));
await page.evaluateOnNewDocument(() => {
  window.confirm = () => true;
  window.alert = () => {};
});
await page.goto(url, { waitUntil: 'load' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Click the first button whose text matches; returns whether one was found. */
const clickText = (re, root = 'button') =>
  page.evaluate(
    (src, sel) => {
      const rx = new RegExp(src, 'i');
      const el = [...document.querySelectorAll(sel)].find((b) => rx.test(b.textContent.trim()));
      el?.click();
      return !!el;
    },
    re.source,
    root,
  );

// Dismiss the first-run controls chooser, then start a career: England, Premier League, 11 against 11.
await sleep(1500);
await clickText(/^Skip/);
await sleep(400);
await clickText(/^Career/);
await sleep(1000);
const resumed = await clickText(/continue career/);
if (!resumed) {
  await clickText(/^11v11/);
  const pick = (label, text, idx) =>
    page.evaluate(
      (l, tx, i) => {
        const s = [...document.querySelectorAll('select')].find((x) => (x.closest('label')?.textContent || '').trim().startsWith(l));
        const o = s && (tx ? [...s.options].find((o) => o.text === tx) : s.options[i]);
        if (!o) return false;
        s.value = o.value;
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      },
      label,
      text,
      idx,
    );
  await pick('Country', 'England');
  await sleep(1500);
  await pick('Division', 'Premier League');
  await sleep(800);
  await pick('Club', null, 3);
  await sleep(500);
  await clickText(/^Preview/);
  await sleep(1500);
  await clickText(/^Start career/);
}
await sleep(3000);
if (process.env.DEBUG)
  console.log(
    await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 600)),
    await page.evaluate(() => document.querySelectorAll('.tile').length),
  );

const AUDIT = () => {
  const issues = [];
  const vw = document.documentElement.clientWidth;
  const text = (e) => (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (document.documentElement.scrollWidth > vw + 1)
    issues.push({ kind: 'overflow-x', detail: document.documentElement.scrollWidth - vw + 'px wider than the screen' });
  for (const e of document.querySelectorAll('button, select, input, [role=button], .tile, a')) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue;
    if (r.height < 36 || r.width < 36)
      issues.push({ kind: 'small-target', detail: `${text(e) || e.tagName} is ${Math.round(r.width)}x${Math.round(r.height)}px` });
    if (!text(e) && !e.closest('label')) issues.push({ kind: 'unlabelled', detail: e.tagName + (e.className ? '.' + String(e.className).split(' ')[0] : '') });
    if (!e.closest('.scroll-x') && (r.right > vw + 1 || r.left < -1)) issues.push({ kind: 'off-screen', detail: `${text(e)} sits outside the screen` });
  }
  for (const e of document.querySelectorAll('h1,h2,h3,p,span,b,td,li,small')) {
    if (e.children.length) continue;
    const r = e.getBoundingClientRect();
    if (r.width && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible') issues.push({ kind: 'clipped-text', detail: text(e) });
  }
  const main = document.querySelector('.career-body, .page, main, .screen') ?? document.body;
  if ((main.innerText || '').trim().length < 12) issues.push({ kind: 'empty-screen', detail: 'almost no text' });
  return issues;
};

const report = { viewport: { W, H }, screens: [], buttons: [], errors: [] };
const seen = new Set();
const title = () =>
  page.evaluate(() => {
    const back = [...document.querySelectorAll('button')].find((x) => /^back$/i.test(x.textContent.trim()));
    return (back?.parentElement?.innerText ?? document.title).split('\n').filter(Boolean).slice(1, 2).join(' ').slice(0, 80);
  });
const atHub = () => page.evaluate(() => /CAREER HUB/i.test(document.body.innerText) && !!document.querySelector('.tile'));
const MAX_DEPTH = Number(arg('--depth', 3));
const MAX_SCREENS = Number(arg('--screens', 70));
const MAX_BUTTONS = Number(arg('--buttons', 6));
const SKIP = /^(back|home)$|resign|delete|new career|quit|sack|reset|start new|clear (all|save)|export|import/i;

/** Open the screen at a path of tile indices from the hub. */
async function open(path) {
  for (const i of path) {
    const ok = await page.evaluate((n) => {
      const t = document.querySelectorAll('.tile')[n];
      t?.click();
      return !!t;
    }, i);
    if (!ok) return false;
    await sleep(350);
  }
  return true;
}
async function home() {
  for (let k = 0; k < 12 && !(await atHub()); k++) {
    await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => /^back$/i.test(x.textContent.trim()))?.click());
    await sleep(150);
  }
}

async function visit(path, depth) {
  const key = path.join('.');
  if (seen.has(key) || depth > MAX_DEPTH || report.screens.length >= MAX_SCREENS) return;
  seen.add(key);
  if (!(await open(path))) return;
  const name = (await title()) || 'screen ' + key;
  const issues = await page.evaluate(AUDIT);
  if (SHOTS) await page.screenshot({ path: join(OUT, `${W}x${H}-${key || 'hub'}.png`), timeout: 20000 }).catch(() => {});
  const tiles = await page.evaluate(() => [...document.querySelectorAll('.tile')].map((t) => t.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)));
  const buttons = await page.evaluate(() =>
    [...document.querySelectorAll('button:not(.tile)')].map((b) => b.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)),
  );
  report.screens.push({ path: key || 'hub', name, tiles: tiles.length, buttons: buttons.length, issues });
  writeFileSync(join(OUT, `report-${W}x${H}.json`), JSON.stringify({ ...report, errors: [...new Set(consoleErrors)] }, null, 2));
  console.log(`[${report.screens.length}] ${key || 'hub'} ${name} (${tiles.length} tiles, ${buttons.length} buttons, ${issues.length} findings)`);
  // Press each plain button once (state-changing ones included); the screen is re-opened after each.
  const labels = [...new Set(buttons.filter((t) => t && !SKIP.test(t)))].slice(0, MAX_BUTTONS);
  for (const label of labels) {
    const before = consoleErrors.length;
    await home();
    await open(path);
    const hit = await page.evaluate((l) => {
      const b = [...document.querySelectorAll('button:not(.tile)')].find((x) => x.textContent.trim().replace(/\s+/g, ' ').slice(0, 30) === l);
      b?.click();
      return !!b;
    }, label);
    await sleep(250);
    const fresh = consoleErrors.slice(before);
    report.buttons.push({ screen: name, button: label, clicked: hit, errors: fresh });
  }
  await home();
  for (let i = 0; i < Math.min(tiles.length, 9); i++) {
    await home();
    await visit([...path, i], depth + 1);
  }
}

await home();
await visit([], 0);
report.errors = [...new Set(consoleErrors)];
writeFileSync(join(OUT, `report-${W}x${H}.json`), JSON.stringify(report, null, 2));
const total = report.screens.reduce((a, s) => a + s.issues.length, 0);
console.log(`${report.screens.length} screens, ${report.buttons.length} buttons pressed, ${total} layout findings, ${report.errors.length} console errors`);
await browser.close();
server?.close();
process.exit(0);
