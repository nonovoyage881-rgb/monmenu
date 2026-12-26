/* Hors connexion : l'appli est gardée en cache ; ajouts.json est toujours redemandé en ligne d'abord. */
const CACHE = "ca-mijote-v18";
const SHELL = ["./", "index.html", "styles.css", "app.js", "sync.js", "sync-config.js", "data/ebook.js", "credits.js", "manifest.webmanifest", "ajouts.json",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Réseau d'abord (pour recevoir les mises à jour), cache si hors connexion
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); const key = url.pathname.endsWith("ajouts.json") ? "ajouts.json" : e.request; caches.open(CACHE).then(c => c.put(key, copy)); }
    return res;
  }).catch(() => caches.match(url.pathname.endsWith("ajouts.json") ? "ajouts.json" : e.request, {ignoreSearch: true}).then(r => r || caches.match("index.html"))));
});
