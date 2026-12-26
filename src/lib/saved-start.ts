/**
 * Siden appen åpnes på (den kommende turen, ellers forsiden), slik den så ut sist, lagret på telefonen. sw.js viser den med
 * en gang når appen åpnes fra hjemskjermen, og SavedStart henter nytt innhold rett etterpå. Navnene må være like i public/sw.js.
 */
export const START_CACHE = "forside";
export const START_KEY = "/oppstart/forside";
/** Hvilken side den lagrede kopien er av. */
export const PATH_HEADER = "X-Blatur-Path";
/** Eldre enn dette kommer siden fra telefonen, ikke fra serveren. */
const STALE_AFTER_MS = 10_000;

export const isStale = (renderedAt: number, now: number) => now - renderedAt > STALE_AFTER_MS;

/** Installert app på iPhone. Der er lageret skilt fra Safari, så den lagrede siden aldri dukker opp i en vanlig fane. */
export const isInstalledOnIphone = () => "standalone" in navigator && navigator.standalone === true && "caches" in window;

/** Henter siden appen åpnes på som en hel side og lagrer den. */
export async function saveStart(signal: AbortSignal) {
  const res = await fetch("/apne", { headers: { Accept: "text/html" }, cache: "no-store", signal });
  const { pathname } = new URL(res.url);
  if (!res.ok || !(pathname === "/" || pathname.startsWith("/tur/"))) return;
  const html = await res.text();
  const cache = await caches.open(START_CACHE);
  if (signal.aborted) return;
  await cache.put(START_KEY, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", [PATH_HEADER]: pathname } }));
}

export async function forgetStart() {
  if ("caches" in globalThis) await caches.delete(START_CACHE);
}
