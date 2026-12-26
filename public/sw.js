// Service worker for Blåtur: push-varsler, klikk på varsler og oppstart fra hjemskjermen.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Åpnes appen fra hjemskjermen, vises en liten lagret side med en gang i stedet for hvit skjerm mens forsiden hentes.
// Den går selv videre til /?apnet=1, som aldri fanges her, så det kan ikke gå i ring.
// Siden er bare lagret i installert app på iPhone (se register-sw.tsx). Alt annet går rett til nettet.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET" || request.referrer) return;
  const url = new URL(request.url);
  if (url.pathname !== "/" || url.search) return;
  event.respondWith(
    caches.match("/oppstart/start.html").catch(() => undefined).then((start) => start || fetch(request)),
  );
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
      // Adressen er den vinduet ble åpnet med, og fra hjemskjermen er det /?apnet=1.
      for (const c of list) {
        if (c.url.replace("/?apnet=1", "/") === url && "focus" in c) return c.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
