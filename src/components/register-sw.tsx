"use client";
import { useEffect } from "react";

const START_CACHE = "oppstart";

/** Lagrer siden sw.js viser mens appen starter. Bare i installert app på iPhone, Android lager sin egen oppstartsskjerm. */
async function saveStartPage() {
  if (!("standalone" in navigator) || navigator.standalone !== true || !("caches" in window)) return;
  const cache = await caches.open(START_CACHE);
  await cache.add("/oppstart/start.html");
}

export function RegisterServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
      saveStartPage().catch(() => {}); // uten den starter appen som før
    }
  }, []);
  return null;
}
