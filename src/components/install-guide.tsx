"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

// Veiledning for å legge Blåtur til på hjemskjermen (PWA), som trengs for push-varsler på iPhone.

/** Adressen slik folk skriver den. Den sender videre til www.royeste.no. */
const SITE_ADDRESS = "royeste.no";

type Platform = "ios" | "android" | "desktop";
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function detect(): { platform: Platform; standalone: boolean; iosOtherBrowser: boolean } {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return { platform: ios ? "ios" : /Android/.test(ua) ? "android" : "desktop", standalone, iosOtherBrowser: ios && /CriOS|FxiOS|EdgiOS/.test(ua) };
}

let deferred: InstallPrompt | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallPrompt; });
}

const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <li className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-fjord-600 text-sm font-bold text-white">{n}</span><span className="pt-0.5">{children}</span></li>
);

export function InstallGuide() {
  const [info, setInfo] = useState<ReturnType<typeof detect> | null>(null);
  const [tab, setTab] = useState<Platform>("ios");
  const [canPrompt, setCanPrompt] = useState(false);
  useEffect(() => {
    const d = detect();
    // Leser nettleseren etter første render (komponenten rendres også på serveren).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInfo(d); setTab(d.platform === "desktop" ? "ios" : d.platform); setCanPrompt(!!deferred);
  }, []);

  return (
    <div className="flex flex-col gap-4">
      {info?.standalone && <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">✅ Du har allerede åpnet Blåtur som app. Gå rett til steg 2 under.</p>}
      <section className="card flex flex-col gap-3">
        <h2 className="h2">1. Legg Blåtur på hjemskjermen</h2>
        <p className="muted">Blåtur er en nettapp. Den installeres fra nettleseren, ikke fra App Store eller Google Play. Det tar ti sekunder.</p>
        <div className="flex rounded-full bg-fjord-50 p-1 text-sm font-semibold">
          {(["ios", "android"] as const).map((p) => (
            <button key={p} onClick={() => setTab(p)} className={`seg ${tab === p ? "bg-white text-fjord-700 shadow-sm" : "text-slate-600"}`}>{p === "ios" ? "📱 iPhone" : "🤖 Android"}</button>
          ))}
        </div>
        {tab === "ios" ? (
          <>
            {info?.iosOtherBrowser && <p className="rounded-2xl bg-sun-300/50 px-3 py-2 text-sm">Du bruker en annen nettleser enn Safari. Det går fint på nyere iPhone, men får du ikke valget, åpne siden i <b>Safari</b>.</p>}
            <ol className="flex flex-col gap-3 text-sm">
              <Step n={1}>Åpne <b>{SITE_ADDRESS}</b> i <b>Safari</b>.</Step>
              <Step n={2}>Trykk på <b>Del</b>-knappen <span className="rounded bg-fjord-50 px-1.5">⬆︎</span> nederst (eller øverst på iPad). Ser du den ikke, trykk på <b>•••</b> først.</Step>
              <Step n={3}>Bla ned og velg <b>Legg til på Hjem-skjerm</b>.</Step>
              <Step n={4}>Trykk <b>Legg til</b>. Åpne Blåtur fra ikonet på hjemskjermen fra nå av.</Step>
            </ol>
            <p className="muted text-xs">Varsler på iPhone krever iOS 16.4 eller nyere, og virker bare når appen er åpnet fra hjemskjermen.</p>
          </>
        ) : (
          <>
            {canPrompt && <button onClick={async () => { await deferred?.prompt(); deferred = null; setCanPrompt(false); }} className="btn">📲 Installer Blåtur</button>}
            <ol className="flex flex-col gap-3 text-sm">
              <Step n={1}>Åpne <b>{SITE_ADDRESS}</b> i <b>Chrome</b>.</Step>
              <Step n={2}>Trykk på menyen <b>⋮</b> øverst til høyre.</Step>
              <Step n={3}>Velg <b>Installer app</b> (eller <b>Legg til på startsiden</b>).</Step>
              <Step n={4}>Bekreft med <b>Installer</b>. Blåtur dukker opp blant appene dine.</Step>
            </ol>
          </>
        )}
      </section>
      <section className="card flex flex-col gap-3">
        <h2 className="h2">2. Slå på varsler</h2>
        <ol className="flex flex-col gap-3 text-sm">
          <Step n={1}>Åpne Blåtur fra ikonet på hjemskjermen.</Step>
          <Step n={2}>Trykk på <b>Profil</b> øverst til høyre, og så på <b>🔔 Slå på varsler</b>.</Step>
          <Step n={3}>Trykk <b>Tillat</b> når telefonen spør.</Step>
        </ol>
        <p className="muted text-xs">Har du sagt nei ved et uhell? iPhone: Innstillinger › Varslinger › Blåtur. Android: hold inne app-ikonet › Appinfo › Varsler.</p>
        <Link href="/profil" className="btn-ghost py-3">Til Profil og varsler</Link>
      </section>
    </div>
  );
}

const DISMISS_KEY = "blatur-install-dismissed";

/** Liten boble som vises på mobil når appen er åpnet i nettleseren i stedet for fra hjemskjermen. */
export function InstallBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const d = detect();
    const dismissed = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShow(!d.standalone && d.platform !== "desktop" && Date.now() - dismissed > 7 * 86_400_000 && !location.pathname.startsWith("/installer"));
  }, []);
  if (!show) return null;
  return (
    <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-fjord-950 p-3 pl-4 text-sm text-white shadow-xl">
      <span className="text-2xl">📲</span>
      <span className="flex-1">Legg Blåtur på hjemskjermen for å få varsler.</span>
      <Link href="/installer" className="rounded-xl bg-sun-400 px-3 py-2 font-semibold text-fjord-950">Slik gjør du</Link>
      <button onClick={() => { localStorage.setItem(DISMISS_KEY, String(Date.now())); setShow(false); }} className="px-1 text-fjord-200" aria-label="Lukk">✕</button>
    </div>
  );
}
