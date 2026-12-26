"use client";
import { useEffect, useState } from "react";
import { PendingButton, useLeaving } from "@/components/pending";
import { NEXT_COOKIE } from "@/lib/util";

// Supabase-klienten er stor og trengs bare her. Den hentes når knappen vises, ikke av alle som åpner forsiden.
const loadClient = () => import("@/lib/supabase/client");

/**
 * Google stopper innlogging i innebygde nettlesere (Messenger, Instagram, Snapchat, Facebook, LinkedIn osv.)
 * med «403 disallowed_useragent». Lenker deles ofte i gruppechatter, så vi sier fra før man prøver.
 */
function inAppBrowser(ua: string): string | null {
  if (/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(ua)) return "Messenger/Facebook";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/Snapchat/i.test(ua)) return "Snapchat";
  if (/LinkedInApp/i.test(ua)) return "LinkedIn";
  if (/musical_ly|TikTok|BytedanceWebview/i.test(ua)) return "TikTok";
  if (/\bLine\//i.test(ua)) return "Line";
  if (/Android.*; wv\)/i.test(ua)) return "en app";
  return null;
}

export function GoogleLogin({ next = "/" }: { next?: string }) {
  const [inApp, setInApp] = useState<string | null>(null);
  const [busy, setBusy] = useLeaving();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    // Leser nettleseren etter første render (komponenten rendres også på serveren).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInApp(inAppBrowser(navigator.userAgent));
    loadClient().catch(() => {}); // hentes på forhånd; feiler det, prøver login() igjen
  }, []);

  async function login() {
    setBusy(true);
    setError(null);
    // Husk målet (f.eks. /bli-med/<kode>) i 10 minutter i tilfelle Supabase sender oss tilbake uten ?next=.
    const secure = location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${NEXT_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=600; samesite=lax${secure}`;
    const started = await loadClient()
      .then(({ createClient }) => createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      }))
      .then(({ error }) => !error, () => false);
    if (!started) {
      setError("Fikk ikke startet innloggingen. Sjekk nettet og prøv igjen.");
      setBusy(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(location.href).catch(() => {});
    setCopied(true);
  }

  return (
    <div className="flex flex-col gap-3">
      {inApp && (
        <div className="rounded-2xl bg-sun-300/50 px-4 py-3 text-sm text-fjord-950">
          <p className="font-semibold">Åpne siden i Safari eller Chrome for å logge inn</p>
          <p className="mt-1">Du ser Blåtur inne i {inApp}, og der stopper Google innloggingen. Trykk på <b>⋯</b> eller <b>Del</b>-knappen og velg <b>Åpne i nettleser</b>, eller kopier lenken og lim den inn i Safari eller Chrome.</p>
          <button type="button" onClick={copy} className="btn-ghost mt-2 bg-white">{copied ? "✅ Lenken er kopiert" : "📋 Kopier lenken"}</button>
        </div>
      )}
      <PendingButton type="button" onClick={login} pending={busy} pendingLabel="Sender deg til Google …" className="btn w-full">
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
          <path fill="#fff" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1a5.98 5.98 0 0 1 0-11.96c1.84 0 3.07.78 3.78 1.46l2.57-2.48C16.7 3.67 14.56 2.7 12 2.7a9.3 9.3 0 1 0 0 18.6c5.37 0 8.93-3.77 8.93-9.09 0-.61-.07-1.08-.16-1.55z" />
        </svg>
        Logg inn med Google
      </PendingButton>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
