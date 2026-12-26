"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const icons: Record<string, React.ReactNode> = {
  route: <><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7" fill="none" /></>,
  flag: <><path d="M5 21V4" fill="none" strokeLinecap="round" /><path d="M5 4h11l-2 4 2 4H5" /></>,
  bag: <><path d="M5 8h14l-1 12H6z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" fill="none" /></>,
  map: <><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z" /><path d="M9 4v14M15 6v14" fill="none" /></>,
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M15.5 14.2A5 5 0 0 1 21 19" fill="none" /></>,
};

export function TripNav({ id, isOrganizer }: { id: string; isOrganizer: boolean }) {
  const path = usePathname();
  const base = `/tur/${id}`;
  const tabs = [
    { href: base, label: "Reisen", icon: "route" },
    { href: `${base}/sidequests`, label: "Sidequests", icon: "flag" },
    ...(isOrganizer ? [{ href: `${base}/plan`, label: "Plan", icon: "map" }] : []),
    { href: `${base}/pakkeliste`, label: "Pakking", icon: "bag" },
    { href: `${base}/gjengen`, label: "Gjengen", icon: "people" },
  ];
  return (
    <nav aria-label="Hovedmeny" className="fixed inset-x-0 bottom-0 z-20 border-t border-fjord-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg">
      <ul className="mx-auto flex max-w-2xl">
        {tabs.map((t) => {
          const active = t.href === base
            ? path === base || path.startsWith(`${base}/betaling`)
            : path.startsWith(t.href) || (t.icon === "map" && path.startsWith(`${base}/hint`)); // hint ligger som et valg under Plan
          return (
            <li key={t.href} className="flex-1">
              <Link href={t.href} aria-current={active ? "page" : undefined} className={`flex flex-col items-center gap-1 px-1 pb-2.5 pt-2.5 text-xs transition ${active ? "font-bold text-fjord-600" : "font-medium text-slate-600 hover:text-fjord-700"}`}>
                <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.7} strokeLinecap="round" strokeLinejoin="round">
                  {icons[t.icon]}
                </svg>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
