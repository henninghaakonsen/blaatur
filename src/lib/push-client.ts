import type { PushFailure } from "@/lib/push-rules";

// Slår varsler av og på i nettleseren. Alle feil får en årsak, så brukeren aldri trykker uten at noe skjer.

const SERVICE_WORKER_TIMEOUT_MS = 10_000;
const SUBSCRIBE_TIMEOUT_MS = 20_000;
const API_TIMEOUT_MS = 20_000;

export class PushError extends Error {
  constructor(readonly reason: PushFailure, cause?: unknown) {
    super(reason, { cause });
  }
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Avbryter ventingen, så brukeren får beskjed selv om nettleseren aldri svarer. */
async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DOMException("", "TimeoutError")), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Registrerer service workeren hvis den mangler. `ready` alene venter for alltid når registreringen har feilet. */
async function serviceWorker(): Promise<ServiceWorkerRegistration> {
  const ready = navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then(() => navigator.serviceWorker.ready);
  try {
    return await withTimeout(ready, SERVICE_WORKER_TIMEOUT_MS);
  } catch (e) {
    throw new PushError("service-worker", e);
  }
}

async function callApi(method: "GET" | "POST" | "DELETE", body?: object): Promise<Response> {
  const res = await fetch("/api/push", {
    method, cache: "no-store", signal: AbortSignal.timeout(API_TIMEOUT_MS),
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }).catch((e) => { throw new PushError("offline", e); });
  if (res.status === 401) throw new PushError("signed-out");
  if (res.status === 503) throw new PushError("not-configured");
  if (!res.ok) throw new PushError("server");
  return res;
}

async function fetchPublicKey(): Promise<string> {
  const { publicKey } = (await (await callApi("GET")).json()) as { publicKey: string };
  return publicKey;
}

const sameKey = (used: ArrayBuffer | null, key: Uint8Array) =>
  !!used && used.byteLength === key.length && new Uint8Array(used).every((byte, i) => byte === key[i]);

/** Bruker abonnementet enheten har, hvis det passer med nøkkelen. Ellers lages et nytt, for nettleseren godtar bare ett. */
async function subscribe(reg: ServiceWorkerRegistration, publicKey: string): Promise<{ sub: PushSubscription; isNew: boolean }> {
  const applicationServerKey = urlBase64ToUint8Array(publicKey);
  const existing = await reg.pushManager.getSubscription();
  if (existing && sameKey(existing.options.applicationServerKey, applicationServerKey)) return { sub: existing, isNew: false };
  await existing?.unsubscribe();
  return { sub: await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }), isNew: true };
}

/**
 * Må kalles rett fra et trykk: iPhone viser bare spørsmålet hvis det kommer før vi venter på noe annet.
 * Svarer om testvarselet ble sendt.
 */
export async function enablePush(): Promise<{ testSent: boolean }> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new PushError(permission === "denied" ? "denied" : "dismissed");
  const [publicKey, reg] = await Promise.all([fetchPublicKey(), serviceWorker()]);
  const { sub, isNew } = await withTimeout(subscribe(reg, publicKey), SUBSCRIBE_TIMEOUT_MS)
    .catch((e) => { throw new PushError(Notification.permission === "denied" ? "denied" : "subscribe", e); });
  try {
    const res = await callApi("POST", { subscription: sub.toJSON() });
    return (await res.json()) as { testSent: boolean };
  } catch (e) {
    // Serveren kjenner ikke den nye enheten, så den skal heller ikke se ut som om varsler er på.
    if (isNew) await sub.unsubscribe().catch(() => false);
    throw e;
  }
}

export async function disablePush(): Promise<void> {
  const sub = await (await serviceWorker()).pushManager.getSubscription();
  if (!sub) return;
  await callApi("DELETE", { endpoint: sub.endpoint });
  await sub.unsubscribe();
}

export async function isPushEnabled(): Promise<boolean> {
  return !!(await (await serviceWorker()).pushManager.getSubscription());
}

/** Årsaken til en feil. Sendes også til serverloggen, siden feil på telefonen ellers er usynlige for oss. */
export function reportPushError(e: unknown): PushFailure {
  const reason = e instanceof PushError ? e.reason : "subscribe";
  const error = e instanceof PushError ? e.cause : e;
  const name = (error as { name?: string } | undefined)?.name;
  void fetch("/api/push/feil", {
    method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason, name }),
  }).catch(() => {}); // loggen er bare til hjelp for oss, og brukeren har allerede fått beskjed
  return reason;
}
