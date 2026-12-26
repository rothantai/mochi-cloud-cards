/* Offline support. Pages load from the network when there is one; otherwise from the copy saved on the device.
   After each online visit the whole list is re-checked, so updates need no version change here. */
const SITE = 'mochi-cloud-cards';            // both study sites share one origin, so every cache name starts with this
const FILES = [
  'index.html',
  'apple-touch-icon.png',
];
const PAGES = SITE + '-files', FONTS = SITE + '-fonts', AUDIO = SITE + '-audio', WAIT = 4000;

const keyOf = url => { const u = new URL(url); return u.origin + u.pathname.replace(/\/$/, '/index.html'); };  // ignore ?v=

/* Download everything first and save only if all of it arrived, so pages and scripts always match. */
async function refresh() {
  const got = await Promise.all(FILES.map(async f => {
    const url = new URL(f, self.registration.scope).href;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status + ' ' + url);
    return [keyOf(url), res];
  }));
  const cache = await caches.open(PAGES);
  await Promise.all(got.map(([k, res]) => cache.put(k, res)));
}

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(refresh()); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

/* Word audio: audio/index.json lists every file with a short hash of its content. Each file is stored once under
   its address + ?v=hash, so only missing or changed files are downloaded. Whatever has arrived is kept, and the
   next visit carries on from there. Kept apart from refresh(), so it can never hold up a page update. */
let syncing = null;
const audioUrl = f => new URL('audio/' + encodeURIComponent(f), self.registration.scope).href;
function syncAudio() { return syncing || (syncing = doSync().catch(() => {}).then(() => { syncing = null; })); }
async function doSync() {
  const res = await fetch(new URL('audio/index.json', self.registration.scope).href, { cache: 'no-cache' });
  if (!res.ok) return;
  const want = Object.entries(await res.json()).map(([f, v]) => audioUrl(f) + '?v=' + v);
  const cache = await caches.open(AUDIO), have = new Set((await cache.keys()).map(r => r.url));
  const todo = want.filter(u => !have.has(u));
  let failed = 0;
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (todo.length && failed < 8) {        // several failures in a row: probably offline, try again next time
      const url = todo.shift();
      try {
        const r = await fetch(url, { cache: 'no-cache' });
        if (!r.ok || !/^audio\//.test(r.headers.get('Content-Type') || '')) throw new Error('not audio');
        await cache.put(url, r);
        failed = 0;
      } catch (err) { failed++; }
    }
  }));
  // Old copies go only when the new one is here
  const now = (await cache.keys()).map(r => r.url), keep = new Set(want), path = u => u.split('?')[0];
  const fresh = new Set(now.filter(u => keep.has(u)).map(path)), names = new Set(want.map(path));
  await Promise.all(now.filter(u => !keep.has(u) && (fresh.has(path(u)) || !names.has(path(u)))).map(u => cache.delete(u)));
}
self.addEventListener('message', e => { if (e.data === 'audio') e.waitUntil(syncAudio()); });

/* Safari asks for audio in pieces (Range) and refuses a full answer to that, so cut the piece from the stored file. */
async function audio(req) {
  const hit = await (await caches.open(AUDIO)).match(req.url, { ignoreSearch: true });
  if (!hit) return fetch(req);
  const range = req.headers.get('Range');
  if (!range) return hit;
  const all = await hit.arrayBuffer(), size = all.byteLength, m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let from = 0, to = size - 1;
  if (m && m[1]) { from = +m[1]; if (m[2]) to = Math.min(+m[2], to); }
  else if (m && m[2]) from = Math.max(0, size - m[2]);
  if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  return new Response(all.slice(from, to + 1), { status: 206, statusText: 'Partial Content', headers: {
    'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg', 'Content-Length': String(to - from + 1),
    'Content-Range': `bytes ${from}-${to}/${size}`, 'Accept-Ranges': 'bytes' } });
}

async function page(req) {
  const saved = async () => (await caches.open(PAGES)).match(keyOf(req.url));
  const net = fetch(req);
  net.catch(() => {});
  try {
    const res = await Promise.race([net, new Promise((_, no) => setTimeout(no, WAIT, new Error('slow')))]);
    if (res.status < 500) return res;
    return (await saved()) || res;
  } catch (err) {
    return (await saved()) || net;   // slow with nothing saved: keep waiting for the network
  }
}

async function font(req) {
  const cache = await caches.open(FONTS), hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
  if (res.ok) await cache.put(req.url, res.clone());
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(font(req).catch(() => Response.error())); return; }
  if (!req.url.startsWith(self.registration.scope)) return;
  if (/\/audio\/[^/]+\.mp3$/.test(url.pathname)) { e.respondWith(audio(req)); return; }
  e.respondWith(page(req));
  if (req.mode === 'navigate') e.waitUntil(refresh().catch(() => {}));
});
