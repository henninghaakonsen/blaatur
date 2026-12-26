"use client";
import { useEffect, type MouseEvent } from "react";
import { Spinner, useLeaving } from "@/components/pending";

/** Lenken til Strava. Selve knappen er Stravas og kan ikke endres, så ventetilstanden står under. */
export function StravaConnect() {
  const [leaving, setLeaving] = useLeaving();
  useEffect(() => {
    // På mobil kan Strava-appen åpne seg over siden. Kommer man tilbake uten å fullføre, skal ringen bort.
    const onVisible = () => { if (document.visibilityState === "visible") setLeaving(false); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [setLeaving]);
  function handleClick(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // åpnes i en annen fane
    if (leaving) return e.preventDefault();
    setLeaving(true);
  }
  return (
    <div className="flex flex-col gap-2">
      <a href="/api/strava/connect" aria-label="Connect with Strava" className="self-start" onClick={handleClick}>
        {/* Offisiell knapp fra Strava (developers.strava.com/guidelines), 48 px høy, ikke endret. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/strava/btn_strava_connect_with_orange.svg" alt="Connect with Strava" height={48} className="h-12 w-auto" />
      </a>
      <p role="status" className={leaving ? "flex items-center gap-2 text-sm font-medium" : "sr-only"}>{leaving && <><Spinner /> Sender deg til Strava …</>}</p>
    </div>
  );
}
