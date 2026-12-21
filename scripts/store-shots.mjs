/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

// Store screenshots: boots the built game in headless Chrome, starts a career and saves the main screens
// to docs/store/. Run `npm run build` first.
//
// Usage: node scripts/store-shots.mjs [--url http://127.0.0.1:8772/] [--width 1280 --height 800] [--out docs/store]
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
const OUT = arg('--out', 'docs/store');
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

const shot = (name) => page.screenshot({ path: join(OUT, `${name}-${W}x${H}.png`), timeout: 30000 });
const tile = (re) =>
  page.evaluate((src) => {
    const t = [...document.querySelectorAll('.tile')].find((x) => new RegExp(src, 'i').test(x.textContent.trim()));
    t?.click();
    return !!t;
  }, re.source);
const back = () => page.evaluate(() => [...document.querySelectorAll('button')].find((x) => /^back$/i.test(x.textContent.trim()))?.click());
const SHOTLIST = [
  ['hub', []],
  ['squad', [/^Team/, /^Squad/]],
  ['tactics', [/^Team/, /^Tactics/]],
  ['league-table', [/^Statistics/, /^League table/]],
  ['transfer-search', [/^Transfers/, /^Search/]],
  ['stadium', [/^My club/, /^Stadium/]],
  ['grounds', [/^My club/, /^Grounds/]],
  ['trophy-room', [/^My club/, /^Trophy/]],
];
for (const [name, path] of SHOTLIST) {
  let ok = true;
  for (const re of path) {
    ok = ok && (await tile(re));
    await sleep(600);
    if (!ok) console.log('no tile', re, await page.evaluate(() => [...document.querySelectorAll('.tile')].map((t) => t.textContent.trim().slice(0, 20))));
  }
  if (name === 'transfer-search') (await page.evaluate(() => document.querySelector('.transfer-search button[type=submit]')?.click()), await sleep(800));
  if (ok) {
    await shot(name);
    console.log('saved', name);
  } else console.log('missing', name);
  for (let i = 0; i < path.length; i++) {
    await back();
    await sleep(200);
  }
}
await browser.close();
server?.close();
