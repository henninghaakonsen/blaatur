"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function TripNav({ id, isOrganizer }: { id: string; isOrganizer: boolean }) {
  const path = usePathname();
  const base = `/tur/${id}`;
  const tabs = [
    { href: base, label: "Oversikt" },
    { href: `${base}/trening`, label: "Trening" },
    { href: `${base}/pakkeliste`, label: "Pakkeliste" },
    ...(isOrganizer ? [{ href: `${base}/plan`, label: "Plan 🔒" }, { href: `${base}/hint`, label: "Hint 🔒" }] : []),
    { href: `${base}/gjengen`, label: "Gjengen" },
  ];
  return (
    <nav className="-mx-4 mt-4 flex gap-1 overflow-x-auto px-4 pb-1">
      {tabs.map((t) => {
        const active = path === t.href;
        return (
          <Link key={t.href} href={t.href}
            className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium ${active ? "bg-fjord-600 text-white" : "bg-white text-fjord-700 ring-1 ring-fjord-100"}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
