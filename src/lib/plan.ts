// Hjelpere for steder i planen. Brukes både i appen og i demoen.

export type PlanPlace = {
  id: string; day: string; starts_at: string | null; kind: string; title: string;
  location: string | null; address: string | null; lat: number | null; lng: number | null; map_url: string | null; public_info: string | null;
};

export const KINDS: Record<string, string> = {
  plan: "📌 Plan", aktivitet: "🧗 Aktivitet", transport: "🚌 Transport", mat: "🍽️ Mat", drikke: "🍻 Drikke", overnatting: "🛏️ Overnatting",
};

export const REVEAL_OPTIONS: { value: string; label: string }[] = [
  { value: "before:30", label: "30 min før" },
  { value: "before:120", label: "2 timer før" },
  { value: "before:1440", label: "Dagen før" },
  { value: "immediately", label: "Med en gang" },
  { value: "never", label: "Aldri (bare arrangører)" },
];

export function revealLabel(reveal: string, minutes: number) {
  if (reveal === "immediately") return "Synlig for deltakerne";
  if (reveal === "never") return "Bare arrangører";
  if (minutes >= 1440) return `Avsløres ${Math.round(minutes / 1440)} døgn før`;
  if (minutes >= 60) return `Avsløres ${Math.round(minutes / 60)} t før`;
  return `Avsløres ${minutes} min før`;
}

/** Tolker «59.91, 10.75» eller en Google Maps-lenke med @lat,lng / q=lat,lng. */
export function parseCoords(input: string | null | undefined): { lat: number; lng: number } | null {
  if (!input) return null;
  const m = input.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** Lenke som åpner kartappen med veibeskrivelse. */
export function directionsUrl(p: Pick<PlanPlace, "lat" | "lng" | "address" | "location" | "map_url">) {
  if (p.map_url?.startsWith("https://")) return p.map_url;
  const dest = p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : [p.location, p.address].filter(Boolean).join(", ");
  return dest ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}` : null;
}

/** OpenStreetMap-kart til iframe når vi har koordinater. */
export function embedMapUrl(lat: number, lng: number) {
  const d = 0.006;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - d * 1.6}%2C${lat - d}%2C${lng + d * 1.6}%2C${lat + d}&layer=mapnik&marker=${lat}%2C${lng}`;
}

