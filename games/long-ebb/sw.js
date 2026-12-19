/* build 2026-12-20.1 */
'use strict';
/* The Long Ebb on one phone (GitHub Pages) — the offline helper.
 *
 * tools/github-sync.py copies this file over sw.js in the GitHub copy. The hub
 * keeps its own network-first sw.js, which is right for a hub whose files have
 * just changed; a game on a home screen needs the opposite (PHONE-APP-LESSONS C):
 *
 *   - one cache per build, named after le-build.js, filled on install with the
 *     page and every script, fetched past the browser's own cache;
 *   - answered from that cache first, by exact address, so a page and its
 *     scripts always come from the same build (no ignoreSearch);
 *   - the pictures in a cache of their own, named after their own version, so a
 *     new build does not download the same 2 MB again. They are wanted but never
 *     needed: one that will not load leaves its drawing on the screen;
 *   - a new build waits. No skipWaiting on install and no clients.claim: the
 *     files never change under a game in progress. The page asks it to take over
 *     ('take-over') only at the first screen; otherwise it does so at the next
 *     cold start, when nothing is running;
 *   - old caches go when a new build takes over; other games on the same site
 *     are left alone. */
importScripts('le-build.js', 'art-list.js');
const VER = self.LE_BUILD, L = self.LeArtList;
const PREFIX = 'longebb-';
const CACHE = PREFIX + 'solo-' + VER, ARTS = PREFIX + 'art-' + L.v;
const SHELL = ['index.html', 'finale.js', 'le-build.js', 'le-data.js', 'le-engine.js', 'le-bots.js', 'le-words.js', 'art-list.js', 'le-art.js', 'le-show.js', 'le-host.js', 'le-phone.js',
  'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const ART = [];
for (const k of ['cap', 'place', 'me', 'foe', 'bell']) for (const id of (Array.isArray(L[k]) ? L[k] : Object.keys(L[k]))) ART.push('art/' + k + '-' + id + '.webp?v=' + L.v);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => caches.open(ARTS))
    .then(c => Promise.all(ART.map(u => c.match(new Request(u)).then(hit => hit || c.add(new Request(u))).catch(() => { /* drawn instead */ })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.indexOf(PREFIX) === 0 && k !== CACHE && k !== ARTS).map(k => caches.delete(k)))));
});
self.addEventListener('message', e => {
  if (e.data === 'take-over') self.skipWaiting();
});
self.addEventListener('fetch', e => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (r.mode === 'navigate') {
    /* The page itself: this build's copy, whatever the address's query says. */
    e.respondWith(caches.open(CACHE).then(c => c.match('index.html')).then(hit => hit || fetch(r)));
    return;
  }
  const own = u.pathname.indexOf('/art/') >= 0 ? ARTS : CACHE;
  e.respondWith(caches.open(own).then(c => c.match(r).then(hit => hit || fetch(r).then(res => {
    if (res && res.ok && res.type === 'basic') c.put(r, res.clone()).catch(() => { /* full */ });
    return res;
  }))));
});
