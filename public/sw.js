// Producer Portal service worker. Deliberately small.
// - Pages and API calls always go to the network. Nothing with client data is
//   ever cached on the device (AGENTS.md: no client data outside the submissions table).
// - Hashed build files (/_next/static) and icons are cached, so the app opens fast.
// - If a page can't load because the device is offline, show /offline.html.
const VERSION = "portal-v1";
const SHELL = ["/offline.html", "/icons/mark-white.svg", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
    return;
  }

  // Build files have content hashes in their names, so a cached copy never goes stale.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          // Old deploys' build files are useless once replaced: keep the cache small.
          caches.open(VERSION).then((c) => c.put(req, copy).then(() => c.keys()).then((keys) => {
            const old = keys.filter((k) => new URL(k.url).pathname.startsWith("/_next/static/"));
            return Promise.all(old.slice(0, Math.max(0, old.length - 300)).map((k) => c.delete(k)));
          }));
        }
        return res;
      })),
    );
  }
  // Everything else (pages' data, /api/*) passes straight through to the network.
});
