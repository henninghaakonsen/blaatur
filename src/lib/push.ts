import "server-only";
import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/server";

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
  if (!userIds.length || !configure()) return;
  const admin = createAdminClient();
  const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", userIds);
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload));
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
      }
    }),
  );
}

export async function sendPushToTrip(tripId: string, payload: PushPayload, opts: { exceptUserId?: string } = {}) {
  const admin = createAdminClient();
  const { data } = await admin.from("trip_members").select("user_id").eq("trip_id", tripId);
  const ids = (data ?? []).map((m) => m.user_id).filter((u) => u !== opts.exceptUserId);
  await sendPushToUsers(ids, payload);
}

/** Varsler om hint som har nådd publiseringstidspunktet, og markerer dem som varslet. */
export async function notifyDueHints() {
  const admin = createAdminClient();
  const { data: due } = await admin
    .from("hints").select("id, trip_id, body, trips(name)")
    .is("notified_at", null).lte("publish_at", new Date().toISOString())
    .returns<{ id: string; trip_id: string; body: string; trips: { name: string } }[]>();
  for (const h of due ?? []) {
    // Marker først, så et hint aldri varsles to ganger ved samtidige kjøringer.
    const { data: claimed } = await admin.from("hints").update({ notified_at: new Date().toISOString() })
      .eq("id", h.id).is("notified_at", null).select("id");
    if (!claimed?.length) continue;
    await sendPushToTrip(h.trip_id, {
      title: `Nytt hint: ${h.trips.name} 🔍`,
      body: h.body.length > 120 ? `${h.body.slice(0, 117)}…` : h.body,
      url: `/tur/${h.trip_id}`,
      tag: `hint-${h.id}`,
    });
  }
  return due?.length ?? 0;
}
