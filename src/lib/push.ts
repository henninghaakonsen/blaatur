import "server-only";
import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/server";
import { createLogger } from "@/lib/log";

const log = createLogger("push");

// Leses når koden kjører. Skrives navnet rett på process.env, baker Next.js inn verdien ved bygging, og en nøkkel som er
// lagt til senere, blir aldri brukt.
const runtimeEnv = (name: string) => process.env[name]?.trim() || undefined;

let configured = false;
function configure() {
  if (configured) return true;
  const pub = runtimeEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY");
  const priv = runtimeEnv("VAPID_PRIVATE_KEY");
  if (!pub || !priv) {
    log.warn({ hasPublicKey: !!pub, hasPrivateKey: !!priv }, "Varsler er ikke satt opp: VAPID-nøklene mangler i miljøet");
    return false;
  }
  try {
    webpush.setVapidDetails(runtimeEnv("VAPID_SUBJECT") ?? "https://www.royeste.no", pub, priv);
  } catch {
    // Feilen fra web-push gjentar verdien, som kan være en e-postadresse, så den logges ikke.
    log.error("Varsler er ikke satt opp riktig: VAPID_SUBJECT eller en av VAPID-nøklene er ugyldig");
    return false;
  }
  configured = true;
  return true;
}

/** Den offentlige nøkkelen nettleseren trenger for å slå på varsler, eller null når serveren ikke kan sende varsler. */
export const pushPublicKey = () => (configure() ? runtimeEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY")! : null);

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

const SEND_TIMEOUT_MS = 10_000;

/** Sender varsel til brukere og svarer med hvor mange enheter som fikk det. Døde abonnement ryddes bort automatisk. */
export async function sendPushToUsers(userIds: string[], payload: PushPayload, opts: { onlyEndpoint?: string } = {}): Promise<number> {
  if (!userIds.length || !configure()) return 0;
  const admin = createAdminClient();
  const query = admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", userIds);
  const { data: subs, error } = await (opts.onlyEndpoint ? query.eq("endpoint", opts.onlyEndpoint) : query);
  if (error) {
    log.error({ err: error, recipients: userIds.length }, "Varslene ble ikke sendt: kunne ikke lese varslingsadressene");
    return 0;
  }
  const results = await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { timeout: SEND_TIMEOUT_MS });
        return "sent";
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await admin.from("push_subscriptions").delete().eq("id", s.id);
          return "expired";
        }
        log.warn({ err: e, subscriptionId: s.id }, "Et varsel kunne ikke sendes");
        return "failed";
      }
    }),
  );
  const count = (result: string) => results.filter((r) => r === result).length;
  log.info({ recipients: userIds.length, devices: results.length, sent: count("sent"), expired: count("expired"), failed: count("failed") }, "Varsler sendt");
  return count("sent");
}

export async function sendPushToTrip(tripId: string, payload: PushPayload, opts: { exceptUserId?: string } = {}) {
  const admin = createAdminClient();
  const { data, error } = await admin.from("trip_members").select("user_id").eq("trip_id", tripId);
  if (error) log.error({ err: error, tripId }, "Varslene ble ikke sendt: kunne ikke lese hvem som er med på turen");
  const ids = (data ?? []).map((m) => m.user_id).filter((u) => u !== opts.exceptUserId);
  await sendPushToUsers(ids, payload);
}

/** Varsler om hint som har nådd publiseringstidspunktet, og markerer dem som varslet. */
export async function notifyDueHints() {
  const admin = createAdminClient();
  const { data: due, error } = await admin
    .from("hints").select("id, trip_id, body, trips(name)")
    .is("notified_at", null).lte("publish_at", new Date().toISOString())
    .returns<{ id: string; trip_id: string; body: string; trips: { name: string } }[]>();
  if (error) log.error({ err: error }, "Kunne ikke lese hint som skal varsles");
  for (const h of due ?? []) {
    // Marker først, så et hint aldri varsles to ganger ved samtidige kjøringer.
    const { data: claimed } = await admin.from("hints").update({ notified_at: new Date().toISOString() })
      .eq("id", h.id).is("notified_at", null).select("id");
    if (!claimed?.length) continue;
    log.info({ tripId: h.trip_id, hintId: h.id }, "Varsler om nytt hint");
    await sendPushToTrip(h.trip_id, {
      title: `Nytt hint: ${h.trips.name} 🔍`,
      body: h.body.length > 120 ? `${h.body.slice(0, 117)}…` : h.body,
      url: `/tur/${h.trip_id}`,
      tag: `hint-${h.id}`,
    });
  }
  return due?.length ?? 0;
}
