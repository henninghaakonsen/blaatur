/** Bare tillat relative stier for redirect etter innlogging. */
export function safeNext(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/";
  // Nettlesere tolker «/\\evil.com» som «//evil.com», og kontrolltegn kan lure parseren. Avvis begge.
  if (/[\\\u0000-\u001f]/.test(next)) return "/";
  try {
    const base = "http://blatur.invalid";
    return new URL(next, base).origin === base ? next : "/";
  } catch {
    return "/";
  }
}

/**
 * Hvor brukeren skal etter innlogging. Supabase sender til «Site URL» uten ?next= når redirect-adressen ikke
 * er godkjent, og da ville en som kom fra en invitasjonslenke havnet på forsiden uten å bli med. Derfor huskes
 * målet også i en kort cookie (NEXT_COOKIE) som brukes når parameteren mangler.
 */
export const NEXT_COOKIE = "blatur_next";
export function pickNext(param: string | null | undefined, cookie: string | null | undefined) {
  const fromParam = safeNext(param);
  if (fromParam !== "/") return fromParam;
  return safeNext(cookie ? safeDecode(cookie) : null);
}
const safeDecode = (v: string) => { try { return decodeURIComponent(v); } catch { return null; } };

export function km(m: number | string) {
  return (Number(m) / 1000).toLocaleString("nb-NO", { maximumFractionDigits: 1 });
}

export function duration(s: number | string) {
  const total = Number(s);
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  return h ? `${h} t ${m} min` : `${m} min`;
}

export function daysUntil(date: string) {
  const target = new Date(`${date}T00:00:00`);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 86_400_000);
}

export const fmtDate = (d: string | Date, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) =>
  new Date(typeof d === "string" && d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("nb-NO", { timeZone: "Europe/Oslo", ...opts });

export const SPORT_LABELS: Record<string, string> = {
  Run: "Løping", TrailRun: "Terrengløp", Walk: "Gåtur", Hike: "Fjelltur", Ride: "Sykkel",
  MountainBikeRide: "Terrengsykkel", GravelRide: "Grussykkel", VirtualRide: "Spinning", Swim: "Svømming",
  NordicSki: "Langrenn", BackcountrySki: "Topptur", AlpineSki: "Alpint", Rowing: "Roing", Kayaking: "Kajakk",
  WeightTraining: "Styrke", Workout: "Trening", Yoga: "Yoga", Crossfit: "Crossfit", Elliptical: "Ellipse",
};
export const sportLabel = (s: string) => SPORT_LABELS[s] ?? s;

/** "2027-05-01T18:00" tolket som norsk tid -> Date (UTC). Håndterer sommertid. */
export function osloToUtc(local: string) {
  const asUtc = new Date(`${local.length === 16 ? `${local}:00` : local}Z`);
  const offsetFor = (d: Date) => {
    const name = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Oslo", timeZoneName: "longOffset" })
      .formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    const m = name.match(/GMT([+-])(\d{2}):(\d{2})/);
    return m ? (m[1] === "+" ? 1 : -1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  };
  const first = new Date(asUtc.getTime() - offsetFor(asUtc) * 60_000);
  return new Date(asUtc.getTime() - offsetFor(first) * 60_000);
}
