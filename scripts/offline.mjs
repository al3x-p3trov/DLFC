/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
  .map((entry) => join(entry.parentPath, entry.name).replaceAll('\\', '/').slice(5))
  .sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join('dist', f)));
const cache = 'dream-fc-' + hash.digest('hex').slice(0, 16);
writeFileSync(
  'dist/sw.js',
  `
const cache=${JSON.stringify(cache)};
const files=${JSON.stringify(files)};
self.addEventListener('install',event=>event.waitUntil(caches.open(cache).then(store=>store.addAll(files.map(f=>new Request(f,{cache:'reload'}))))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
for(const key of await caches.keys())if(key.startsWith('dream-fc-')&&key!==cache)await caches.delete(key);
await clients.claim();
})()));
self.addEventListener('fetch',event=>{
const r=event.request;
if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
event.respondWith((async()=>{
const store=await caches.open(cache);
try{const response=await fetch(r);if(response.ok)return response}catch{}
return (await store.match(r.mode==='navigate'?'index.html':r))||Response.error();
})());
});
`,
);
