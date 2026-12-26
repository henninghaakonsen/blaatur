"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { isInstalledOnIphone } from "@/lib/saved-start";
import { safeNext } from "@/lib/util";

const ICON_CACHE = "oppstart";

/** Lagrer siden sw.js viser mens appen starter. Bare i installert app på iPhone, Android lager sin egen oppstartsskjerm. */
async function saveStartPage() {
  if (!isInstalledOnIphone()) return;
  const cache = await caches.open(ICON_CACHE);
  await cache.add("/oppstart/start.html");
}

export function RegisterServiceWorker() {
  const router = useRouter();
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
      saveStartPage().catch(() => {}); // uten den starter appen som før
    }
  }, []);
  // Klikk på et varsel mens appen er åpen: sw.js henter fram appen og sier hvilken side varselet gjelder.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const openPage = ({ data }: MessageEvent) => {
      if (typeof data?.open !== "string") return;
      router.push(safeNext(data.open));
      router.refresh();
    };
    navigator.serviceWorker.addEventListener("message", openPage);
    return () => navigator.serviceWorker.removeEventListener("message", openPage);
  }, [router]);
  return null;
}
