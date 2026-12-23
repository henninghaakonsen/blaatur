"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const icons: Record<string, React.ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  run: <><circle cx="14" cy="4.5" r="2" /><path d="m7 21 3-6 3 2v4M6 12l3-4 5 1 3 4M10 15l-2-3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>,
  flag: <><path d="M5 21V4" fill="none" strokeLinecap="round" /><path d="M5 4h11l-2 4 2 4H5" /></>,
  bag: <><path d="M5 8h14l-1 12H6z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" fill="none" /></>,
  map: <><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" fill="none" /></>,
  bulb: <><path d="M9 18h6M10 21h4" fill="none" strokeLinecap="round" /><path d="M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z" /></>,
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M15.5 14.2A5 5 0 0 1 21 19" fill="none" /></>,
};

export function TripNav({ id, isOrganizer }: { id: string; isOrganizer: boolean }) {
  const path = usePathname();
  const base = `/tur/${id}`;
  const tabs = [
    { href: base, label: "Oversikt", icon: "home" },
    { href: `${base}/sidequests`, label: "Sidequests", icon: "flag" },
    { href: `${base}/pakkeliste`, label: "Pakkeliste", icon: "bag" },
    ...(isOrganizer
      ? [{ href: `${base}/plan`, label: "Plan", icon: "map" }, { href: `${base}/hint`, label: "Hint", icon: "bulb" }]
      : []),
    { href: `${base}/gjengen`, label: "Gjengen", icon: "people" },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-fjord-100 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg">
      <ul className="mx-auto flex max-w-2xl">
        {tabs.map((t) => {
          const active = t.href === base ? path === base || path.startsWith(`${base}/betaling`) : path.startsWith(t.href);
          return (
            <li key={t.href} className="flex-1">
              <Link href={t.href} className={`flex flex-col items-center gap-0.5 px-1 pb-2 pt-2.5 text-[11px] font-semibold transition ${active ? "text-fjord-600" : "text-slate-600 hover:text-fjord-700"}`}>
                <span className={`grid h-7 w-12 place-items-center rounded-full transition ${active ? "bg-fjord-100" : ""}`}>
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8}>
                    {icons[t.icon]}
                  </svg>
                </span>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
