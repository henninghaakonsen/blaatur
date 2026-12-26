"use client";
import { useEffect, useState } from "react";
import { PendingButton, Spinner } from "@/components/pending";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function PushToggle() {
  const [state, setState] = useState<"loading" | "unsupported" | "ios-install" | "denied" | "off" | "on">("loading");
  const [busy, setBusy] = useState(false);
  const [disableFailed, setDisableFailed] = useState(false);

  useEffect(() => {
    (async () => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setState(ios && !standalone ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      setState((await reg.pushManager.getSubscription()) ? "on" : "off");
    })();
  }, []);

  async function enable() {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
      });
      await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON(), test: true }) });
      setState("on");
    } catch {
      setState(Notification.permission === "denied" ? "denied" : "off");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setDisableFailed(false);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setDisableFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (state === "loading") return <p className="muted flex items-center gap-2"><Spinner /> Sjekker …</p>;
  if (state === "ios-install") return <p className="text-sm">På iPhone må du først legge appen til på hjemskjermen: trykk <b>Del</b> og så <b>Legg til på Hjem-skjerm</b>. Åpne den derfra og kom tilbake hit.</p>;
  if (state === "unsupported") return <p className="muted">Denne nettleseren støtter ikke varsler.</p>;
  if (state === "denied") return <p className="text-sm">Varsler er blokkert. Slå dem på for denne siden i innstillingene til nettleseren eller telefonen.</p>;
  return state === "on" ? (
    <div>
      <div className="flex items-center justify-between"><span>✅ Varsler er på for denne enheten</span><PendingButton type="button" onClick={disable} pending={busy} pendingLabel="Slår av …" className="btn-ghost">Slå av</PendingButton></div>
      {disableFailed && <p role="alert" className="mt-2 text-sm font-medium text-red-800">Fikk ikke slått av varsler. Sjekk nettet og prøv igjen.</p>}
    </div>
  ) : (
    <PendingButton type="button" onClick={enable} pending={busy} pendingLabel="Slår på varsler …" className="btn w-full">🔔 Slå på varsler</PendingButton>
  );
}
