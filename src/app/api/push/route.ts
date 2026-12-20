import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, getUser } from "@/lib/supabase/server";
import { sendPushToUsers } from "@/lib/push";

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };

export async function POST(request: NextRequest) {
  const { supabase, user } = await getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const body = (await request.json()) as { subscription: Sub; test?: boolean };
  const s = body.subscription;
  if (!s?.endpoint?.startsWith("https://") || !s.keys?.p256dh || !s.keys?.auth) return new NextResponse("Bad request", { status: 400 });
  // Samme enhet kan ha vært registrert på en annen bruker (endepunktet er hemmelig og bevist av nettleseren).
  await createAdminClient().from("push_subscriptions").delete().eq("endpoint", s.endpoint);
  const { error } = await supabase.from("push_subscriptions")
    .insert({ user_id: user.id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (body.test) await sendPushToUsers([user.id], { title: "Varsler er på 🎉", body: "Du får beskjed når det kommer nye hint.", url: "/" });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const { supabase, user } = await getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const { endpoint } = (await request.json()) as { endpoint: string };
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return NextResponse.json({ ok: true });
}
