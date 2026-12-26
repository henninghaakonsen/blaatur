import "server-only";
import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/server";
import { createLogger } from "@/lib/log";

const log = createLogger("push");

let configured = false;
function configure() {
  if (configured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:blatur@example.com", pub, priv);
  configured = true;
  return true;
}

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

/** Sender varsel til brukere. Døde abonnement ryddes bort automatisk. */
export async function sendPushToUsers(userIds: string[], payload: PushPayload) {
  if (!userIds.length) return;
  if (!configure()) {
    log.warn({ recipients: userIds.length }, "Sender ikke varsler: VAPID-nøklene mangler i miljøet");
    return;
  }
  const admin = createAdminClient();
  const { data: subs, error } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", userIds);
  if (error) {
    log.error({ err: error, recipients: userIds.length }, "Varslene ble ikke sendt: kunne ikke lese varslingsadressene");
    return;
  }
  const results = await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload));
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
