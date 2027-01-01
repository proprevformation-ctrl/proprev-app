// Deux fonctions : montrer une page claire quand il n'y a pas d'Internet, et afficher les alertes « mails à envoyer ».
// Aucune page ni donnée du Cockpit n'est gardée sur le téléphone.
const CACHE = "hors-connexion-1", PAGE = "/hors-connexion.html";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.add(PAGE))); self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).catch(() => caches.match(PAGE)));
});
self.addEventListener("push", (e) => {
  const m = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(m.titre || "Cockpit PROPREV", { body: m.texte || "", icon: "/icones/icone-192.png", tag: "mails-a-envoyer", renotify: true, data: { page: m.page || "/a-envoyer" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const page = new URL(e.notification.data.page, self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(async (l) => {
    // une fenêtre du Cockpit déjà ouverte sur cette page est reprise ; on ne quitte jamais une saisie en cours
    const ouverte = l.find((c) => c.url === page);
    return ouverte ? ouverte.focus() : self.clients.openWindow(page);
  }));
});
