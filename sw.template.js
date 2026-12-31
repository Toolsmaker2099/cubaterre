// Généré par vite.config.ts : __VERSION__ et __FILES__ sont remplacés à chaque construction.
const PREFIX = 'cubaterre-', CACHE = PREFIX + '__VERSION__', FILES = __FILES__;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // D'autres sites partagent la même adresse github.io : on ne touche qu'aux caches du jeu.
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  if (e.request.mode === 'navigate') {
    // Page : réseau d'abord pour recevoir les mises à jour, copie locale si le réseau manque ou traîne.
    // « no-cache » : on demande toujours au serveur s'il y a du nouveau, sinon le navigateur garde sa copie dix minutes.
    const local = () => caches.match('./', { cacheName: CACHE });
    const slow = new Promise(r => setTimeout(r, 3000)).then(local);
    e.respondWith(Promise.race([fetch(e.request, { cache: 'no-cache' }).then(r => (r.ok ? r : local().then(l => l || r))), slow.then(r => r || fetch(e.request))]).catch(async () => (await local()) || Response.error()));
    return;
  }
  e.respondWith(caches.match(e.request, { cacheName: CACHE, ignoreSearch: true }).then(r => r || fetch(e.request)));
});
