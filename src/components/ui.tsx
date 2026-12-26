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

/** Sidens overskrift. Én per side, rett under topplinjen. */
export function PageTitle({ title, sub, action }: { title: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="h1 break-words">{title}</h1>
        {sub && <p className="muted mt-1">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** Topplinjen på alle sider: tilbake til venstre, snarveier til høyre. `below` er en stripe som følger med når linjen står fast. */
export function TopBar({ back, children, below, maxWidth = "max-w-2xl", sticky = true }: { back: React.ReactNode; children?: React.ReactNode; below?: React.ReactNode; maxWidth?: string; sticky?: boolean }) {
  return (
    <header className={`bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur ${sticky ? "sticky top-0 z-20" : ""}`}>
      <div className={`mx-auto flex min-h-16 items-center justify-between gap-3 px-5 ${maxWidth}`}>{back}<div className="flex shrink-0 items-center gap-2">{children}</div></div>
      {below}
    </header>
  );
}
export const BACK_LINK = "-ml-2 inline-flex min-h-11 min-w-0 items-center gap-1.5 px-2 font-semibold text-ink hover:text-fjord-700";

export function Chevron({ direction = "right", className = "" }: { direction?: "left" | "right"; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={direction === "left" ? "m15 5-7 7 7 7" : "m9 5 7 7-7 7"} />
    </svg>
  );
}

const RING = { size: 48, radius: 21 };
/** Sidequest med framdrift som ring rundt ikonet. Pynt: tallene står alltid i teksten ved siden av. */
export function ProgressRing({ value, max, children }: { value: number; max: number; children: React.ReactNode }) {
  const length = 2 * Math.PI * RING.radius;
  const share = max > 0 ? Math.min(1, value / max) : 0;
  const center = RING.size / 2;
  return (
    <span aria-hidden className="relative grid h-12 w-12 shrink-0 place-items-center text-xl">
      <svg viewBox={`0 0 ${RING.size} ${RING.size}`} className="absolute inset-0 -rotate-90" fill="none" strokeWidth={4} strokeLinecap="round">
        <circle cx={center} cy={center} r={RING.radius} className="stroke-fjord-100" />
        {share > 0 && <circle cx={center} cy={center} r={RING.radius} className="stroke-fjord-600" strokeDasharray={`${length * share} ${length}`} />}
      </svg>
      {children}
    </span>
  );
}

export const SEGMENTS = "flex rounded-xl bg-fjord-100 p-1";
export const segment = (active: boolean) =>
  `grid min-h-11 flex-1 place-items-center rounded-lg text-[15px] font-semibold ${active ? "bg-white text-ink shadow-sm" : "text-slate-600"}`;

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
