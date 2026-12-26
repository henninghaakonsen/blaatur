"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { forgetHome, isInstalledOnIphone, isStale, saveHome } from "@/lib/saved-home";

/** Holder den lagrede forsiden fersk. `renderedAt` er når serveren laget siden. Vises bare for innloggede. */
export function SavedHome({ renderedAt }: { renderedAt: number }) {
  const router = useRouter();
  const refreshed = useRef(false);
  useEffect(() => {
    if (!isInstalledOnIphone() || !navigator.onLine) return;
    if (!refreshed.current && isStale(renderedAt, Date.now())) {
      refreshed.current = true;
      router.refresh(); // gir en ny renderedAt, og da lagres siden under
      return;
    }
    const abort = new AbortController();
    saveHome(abort.signal).catch(() => {}); // uten den vises ikonet neste gang, som før
    return () => abort.abort();
  }, [renderedAt, router]);
  return null;
}

/** Den som er logget ut skal ikke se turene sine neste gang appen åpnes. */
export function ForgetSavedHome() {
  useEffect(() => {
    if ("caches" in window) forgetHome().catch(() => {});
  }, []);
  return null;
}
