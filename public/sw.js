// Une seule fonction : montrer une page claire quand il n'y a pas d'Internet.
// Aucune page ni donnée du Cockpit n'est gardée sur le téléphone.
const CACHE = "hors-connexion-1", PAGE = "/hors-connexion.html";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.add(PAGE))); self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match(PAGE)));
});
