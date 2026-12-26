// Service worker for Blåtur: push-varsler, klikk på varsler og oppstart fra hjemskjermen.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const SAVED = "/oppstart/forside";

// Åpnes appen fra hjemskjermen, vises siden den åpnes på slik den var sist med en gang: den kommende turen, ellers forsiden.
// Siden henter selv nytt innhold og lagres på nytt (se saved-start.tsx). Den brukes bare én gang: feiler den, går neste
// oppstart til nettet, så det kan ikke gå i ring. Uten lagret side vises ikonet mens siden hentes. Den går selv videre til
// /apne?apnet=1, som aldri fanges her. Sidene er bare lagret i installert app på iPhone. Alt annet går rett til nettet.
async function savedPage(path, isLaunch) {
  const cache = await caches.open("forside");
  const saved = await cache.match(SAVED);
  if (saved) {
    const savedPath = saved.headers.get("X-Blatur-Path") || "/";
    if (savedPath === path) {
      await cache.delete(SAVED);
      return saved;
    }
    if (isLaunch) return Response.redirect(savedPath); // kommer tilbake hit med riktig adresse
  }
  return isLaunch ? caches.match("/oppstart/start.html") : undefined;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET" || request.referrer || request.isReloadNavigation) return;
  const { pathname, search } = new URL(request.url);
  const isLaunch = pathname === "/" || pathname === "/apne";
  if (search || !(isLaunch || pathname.startsWith("/tur/"))) return;
  event.respondWith(savedPage(pathname, isLaunch).catch(() => undefined).then((saved) => saved || fetch(request)));
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || "Blåtur";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url: data.url || "/" },
      tag: data.tag,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      // Adressen er den vinduet ble åpnet med. Brukeren kan ha gått videre, så siden får beskjed om hvor den skal.
      for (const c of list) {
        if (c.url === url && "focus" in c) {
          c.postMessage({ open: url.slice(self.location.origin.length) });
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
