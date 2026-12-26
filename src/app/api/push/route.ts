import { connection, NextResponse, type NextRequest } from "next/server";
import { createAdminClient, getUser } from "@/lib/supabase/server";
import { pushPublicKey, sendPushToUsers } from "@/lib/push";
import { isPushEndpoint } from "@/lib/push-rules";
import { createLogger } from "@/lib/log";

const log = createLogger("push");

function signedOut() {
  log.info("Varsler kunne ikke endres: brukeren er logget ut");
  return new NextResponse("Unauthorized", { status: 401 });
}

type Sub = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

/** Nøkkelen er offentlig og sendes til alle nettlesere, så ruta krever ikke innlogging. */
export async function GET() {
  await connection(); // miljøvariablene leses per forespørsel, ikke ved bygging
  const publicKey = pushPublicKey();
  if (!publicKey) return NextResponse.json({ error: "not-configured" }, { status: 503 });
  return NextResponse.json({ publicKey });
}

export async function POST(request: NextRequest) {
  const { supabase, user } = await getUser();
  if (!user) return signedOut();
  const body = (await request.json().catch(() => null)) as { subscription?: Sub } | null;
  const s = body?.subscription;
  if (!s?.keys?.p256dh || !s.keys.auth || !isPushEndpoint(s.endpoint)) {
    log.warn({ userId: user.id, knownHost: isPushEndpoint(s?.endpoint) }, "Avviste en ugyldig varslingsadresse");
    return new NextResponse("Bad request", { status: 400 });
  }
  // Samme enhet kan ha vært registrert på en annen bruker (endepunktet er hemmelig og bevist av nettleseren).
  await createAdminClient().from("push_subscriptions").delete().eq("endpoint", s.endpoint);
  const { error } = await supabase.from("push_subscriptions")
    .insert({ user_id: user.id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth });
  if (error) {
    log.error({ err: error, userId: user.id }, "Kunne ikke slå på varsler");
    return NextResponse.json({ error: "not-saved" }, { status: 500 });
  }
  log.info({ userId: user.id }, "Varsler slått på");
  const sent = await sendPushToUsers([user.id], { title: "Varsler er på 🎉", body: "Du får beskjed når det kommer nye hint.", url: "/" }, { onlyEndpoint: s.endpoint });
  return NextResponse.json({ testSent: sent > 0 });
}

export async function DELETE(request: NextRequest) {
  const { supabase, user } = await getUser();
  if (!user) return signedOut();
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint !== "string") return new NextResponse("Bad request", { status: 400 });
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", body.endpoint);
  if (error) {
    log.error({ err: error, userId: user.id }, "Kunne ikke slå av varsler");
    return NextResponse.json({ error: "not-deleted" }, { status: 500 });
  }
  log.info({ userId: user.id }, "Varsler slått av");
  return NextResponse.json({ ok: true });
}
