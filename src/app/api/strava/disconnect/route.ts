import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { deauthorize } from "@/lib/strava";

export async function POST(request: NextRequest) {
  const { user } = await getUser();
  if (user) await deauthorize(user.id);
  return NextResponse.redirect(new URL("/profil?strava=frakoblet", request.url), { status: 303 });
}
