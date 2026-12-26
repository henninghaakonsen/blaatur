"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { BACK_LINK, Chevron } from "@/components/ui";
import { backTarget, EMPTY_TRAIL } from "@/lib/back";
import { arrived, goBack, readTrail, subscribe } from "@/lib/trail-store";

/** Husker hvilke sider man har vært innom. Ligger én gang, i rot-layouten. */
export function BackTracker() {
  const path = usePathname();
  useLayoutEffect(() => arrived(path), [path]);
  return null;
}

/** Tilbakeknappen øverst til venstre. Teksten sier alltid hvor den fører. */
export function BackLink() {
  const path = usePathname();
  const { href, label } = backTarget(path, useSyncExternalStore(subscribe, readTrail, () => EMPTY_TRAIL));
  // Ekte tilbake når det går, så siden åpnes der man var, og telefonens tilbakesveip ikke går i ring.
  return (
    <Link href={href} aria-label={`Tilbake til ${label}`} className={BACK_LINK} onNavigate={(e) => { if (goBack(href)) e.preventDefault(); }}>
      <Chevron direction="left" className="text-slate-600" /><span className="truncate">{label}</span>
    </Link>
  );
}
