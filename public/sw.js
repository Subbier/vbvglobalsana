// vbv.gs-academy.ch Service Worker — Offline-Shell + Push-bereit
const CACHE = "vbvglobalsana-v46-exam-material";
// login.html NICHT precachen — ist host-/tenant-spezifisch (Logo-Inject)
const ASSETS = [
  "/manifest.webmanifest",
  "/icon-192.png", "/icon-512.png", "/icon-512-maskable.png", "/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // HTML immer frisch vom Netz (Tenant-Brand serverseitig injiziert)
  if (req.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname === "/app" || url.pathname === "/") {
    e.respondWith(
      fetch(req).catch(() => caches.match(req))
    );
    return;
  }

  // App-Shell / API: network first for HTML/JSON, cache fallback for static
  if (url.pathname.startsWith("/api/")) return;

  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res && res.ok && (url.pathname.endsWith(".js") || url.pathname.endsWith(".webmanifest") || url.pathname.endsWith(".png"))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});

self.addEventListener("push", (e) => {
  let data = { title: "vbv.gs-academy.ch", body: "" };
  try { if (e.data) data = e.data.json(); } catch (_) { if (e.data) data.body = e.data.text(); }
  e.waitUntil(self.registration.showNotification(data.title || "vbv.gs-academy.ch", {
    body: data.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { url: data.url || "/app" }
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/app";
  e.waitUntil(clients.matchAll({ type: "window" }).then((list) => {
    for (const c of list) { if ("focus" in c) return c.focus(); }
    return clients.openWindow(url);
  }));
});
