"use client";
import { useEffect, useRef, useState } from "react";
import { PendingButton, Spinner } from "@/components/pending";
import { detectPlatform, type Platform } from "@/lib/platform";
import { disablePush, enablePush, isPushEnabled, reportPushError } from "@/lib/push-client";
import { PUSH_FAILURES } from "@/lib/push-rules";

type State = "loading" | "unsupported" | "ios-install" | "ios-update" | "denied" | "off" | "on";
type Message = { kind: "ok" | "error"; text: string };

const TEST_SENT = "Varsler er på. Vi sendte deg et testvarsel, det kommer om noen sekunder.";
const TEST_FAILED = "Varsler er på, men testvarselet kunne ikke sendes. Trykk «Send testvarsel» for å prøve igjen.";
const DISABLE_FAILED = "Fikk ikke slått av varsler. Sjekk nettet og prøv igjen.";

const SIGNED_OUT = "Du er logget ut. Logg inn igjen for å slå av varsler.";

const UNBLOCK: Record<Platform, string> = {
  ios: "Åpne Innstillinger › Varslinger › Blåtur på iPhonen, og slå på Tillat varslinger. Kom så tilbake hit.",
  android: "Hold inne app-ikonet, velg Appinfo › Varsler, og slå dem på. Kom så tilbake hit.",
  desktop: "Slå dem på for denne siden i innstillingene til nettleseren. Kom så tilbake hit.",
};

async function currentState(): Promise<State> {
  const { platform, standalone } = detectPlatform();
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    if (platform !== "ios") return "unsupported";
    return standalone ? "ios-update" : "ios-install";
  }
  if (Notification.permission === "denied") return "denied";
  try {
    return (await isPushEnabled()) ? "on" : "off";
  } catch {
    return "off"; // knappen skal alltid vises. Trykket gir en forklaring hvis feilen fortsatt er der
  }
}

export function PushToggle() {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState<"enable" | "disable" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  // Øker for hver sjekk og hvert trykk, så et svar som kommer for sent ikke skriver over noe nyere.
  const latest = useRef(0);
  const acting = useRef(false);

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      if (acting.current) return;
      const id = ++latest.current;
      const next = await currentState();
      if (mounted && id === latest.current) setState(next);
    };
    // Den som har vært i innstillingene og slått på varsler, skal se det når appen åpnes igjen.
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  function start(action: "enable" | "disable") {
    latest.current++;
    acting.current = true;
    setBusy(action);
    setMessage(null);
  }

  function finish() {
    acting.current = false;
    setBusy(null);
  }

  async function enable() {
    start("enable");
    try {
      const { testSent } = await enablePush();
      setState("on");
      setMessage(testSent ? { kind: "ok", text: TEST_SENT } : { kind: "error", text: TEST_FAILED });
    } catch (e) {
      const reason = reportPushError(e);
      setState(await currentState());
      setMessage(reason === "denied" && Notification.permission === "denied" ? null : { kind: "error", text: PUSH_FAILURES[reason] });
    } finally {
      finish();
    }
  }

  async function disable() {
    start("disable");
    try {
      await disablePush();
      setState("off");
    } catch (e) {
      const reason = reportPushError(e);
      setMessage({ kind: "error", text: reason === "signed-out" ? SIGNED_OUT : DISABLE_FAILED });
    } finally {
      finish();
    }
  }

  if (state === "loading") return <p className="muted flex items-center gap-2"><Spinner /> Sjekker …</p>;
  if (state === "ios-install") return <p className="text-sm">På iPhone må du først legge appen til på hjemskjermen: trykk <b>Del</b> og så <b>Legg til på Hjem-skjerm</b>. Åpne den derfra og kom tilbake hit.</p>;
  if (state === "ios-update") return <p className="text-sm">Varsler krever iOS 16.4 eller nyere. Oppdater iPhonen under <b>Innstillinger › Generelt › Programvareoppdatering</b>.</p>;
  if (state === "unsupported") return <p className="muted">Denne nettleseren støtter ikke varsler.</p>;
  if (state === "denied") return <p role="alert" className="text-sm"><b>{PUSH_FAILURES.denied}</b> {UNBLOCK[detectPlatform().platform]}</p>;
  return (
    <div className="flex flex-col gap-2">
      {state === "on" ? (
        <>
          <div className="flex items-center justify-between"><span>✅ Varsler er på for denne enheten</span><PendingButton type="button" onClick={disable} pending={busy === "disable"} pendingLabel="Slår av …" className="btn-ghost">Slå av</PendingButton></div>
          <PendingButton type="button" onClick={enable} pending={busy === "enable"} pendingLabel="Sender testvarsel …" className="btn-ghost">Send testvarsel</PendingButton>
        </>
      ) : (
        <PendingButton type="button" onClick={enable} pending={busy === "enable"} pendingLabel="Slår på varsler …" className="btn w-full">🔔 Slå på varsler</PendingButton>
      )}
      {message && <p role={message.kind === "error" ? "alert" : "status"} className={`text-sm font-medium ${message.kind === "error" ? "text-red-800" : "text-emerald-800"}`}>{message.text}</p>}
    </div>
  );
}
