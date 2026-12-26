// Små, delte UI-byggeklosser.

const AVATAR_COLORS = ["bg-fjord-600", "bg-sky-700", "bg-indigo-600", "bg-teal-700", "bg-amber-700", "bg-rose-600", "bg-violet-600", "bg-emerald-700"];

export function Avatar({ name, url, size = 36 }: { name: string; url?: string | null; size?: number }) {
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
  const color = AVATAR_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_COLORS.length];
  const style = { width: size, height: size, fontSize: size * 0.38 };
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" style={style} className="shrink-0 rounded-full object-cover ring-2 ring-white" referrerPolicy="no-referrer" />;
  }
  return <span style={style} className={`grid shrink-0 place-items-center rounded-full font-semibold text-white ring-2 ring-white ${color}`}>{initials}</span>;
}

/** Sola i headere. Legges bak fjellene, så den leses som landskap og ikke som en knapp. */
export function Sun({ className = "" }: { className?: string }) {
  return <div className={`absolute rounded-full bg-sun-400 opacity-90 ${className}`} aria-hidden />;
}

/** Fjellsilhuett brukt i headere. */
export function Mountains({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 120" preserveAspectRatio="none" className={className} aria-hidden>
      <path d="M0 120 L0 78 L48 50 L86 72 L142 22 L196 70 L232 46 L290 88 L338 40 L400 74 L400 120 Z" fill="currentColor" opacity="0.35" />
      <path d="M0 120 L0 96 L60 70 L110 92 L168 56 L226 98 L276 72 L330 100 L372 80 L400 92 L400 120 Z" fill="currentColor" opacity="0.6" />
    </svg>
  );
}

export function SectionTitle({ title, action, sub }: { title: string; action?: React.ReactNode; sub?: string }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div>
        <h2 className="h2">{title}</h2>
        {sub && <p className="muted mt-0.5">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-fjord-50 px-4 py-6 text-center">
      <span className="text-3xl">{icon}</span>
      <p className="muted">{children}</p>
    </div>
  );
}

export const SPORT_EMOJI: Record<string, string> = {
  Run: "🏃", TrailRun: "🏃", Walk: "🚶", Hike: "🥾", Ride: "🚴", MountainBikeRide: "🚵", GravelRide: "🚴", VirtualRide: "🚴",
  Swim: "🏊", NordicSki: "⛷️", BackcountrySki: "🎿", AlpineSki: "⛷️", Rowing: "🚣", Kayaking: "🛶", WeightTraining: "🏋️",
  Workout: "💪", Yoga: "🧘", Crossfit: "🏋️", Elliptical: "💪",
};
