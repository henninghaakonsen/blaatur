/**
 * Forsiden slik den så ut sist, lagret på telefonen. sw.js viser den med en gang når appen åpnes fra hjemskjermen, og
 * SavedHome henter nytt innhold rett etterpå. Navnene her må være like i public/sw.js.
 */
export const HOME_CACHE = "forside";
export const HOME_KEY = "/oppstart/forside";
/** Eldre enn dette kommer siden fra telefonen, ikke fra serveren. */
const STALE_AFTER_MS = 10_000;

export const isStale = (renderedAt: number, now: number) => now - renderedAt > STALE_AFTER_MS;

/** Installert app på iPhone. Der er lageret skilt fra Safari, så den lagrede siden aldri dukker opp i en vanlig fane. */
export const isInstalledOnIphone = () => "standalone" in navigator && navigator.standalone === true && "caches" in window;

/** Henter forsiden på nytt som en hel side og lagrer den. */
export async function saveHome(signal: AbortSignal) {
  const res = await fetch("/", { headers: { Accept: "text/html" }, cache: "no-store", signal });
  if (!res.ok || res.redirected) return;
  const html = await res.text();
  const cache = await caches.open(HOME_CACHE);
  if (signal.aborted) return;
  await cache.put(HOME_KEY, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
}

export const forgetHome = () => caches.delete(HOME_CACHE);
