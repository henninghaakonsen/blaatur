import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { authorizeUrl } from "@/lib/strava";

export async function GET(request: NextRequest) {
  const { user } = await getUser();
  if (!user) return NextResponse.redirect(new URL("/", request.url));
  const state = crypto.randomUUID();
  const res = NextResponse.redirect(authorizeUrl(request.nextUrl.origin, state));
  res.cookies.set("strava_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/strava" });
  return res;
}
