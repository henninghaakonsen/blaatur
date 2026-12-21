import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { authorizeUrl } from "@/lib/strava";
import { missingEnv, STRAVA_ENV } from "@/lib/env";

export async function GET(request: NextRequest) {
  const { user } = await getUser();
  if (!user) return NextResponse.redirect(new URL("/", request.url));
  // Uten nøklene ville Strava fått client_id=undefined. Si fra i stedet, og logg hva som mangler.
  const missing = missingEnv(STRAVA_ENV);
  if (missing.length) {
    console.error(`Strava er ikke satt opp. Mangler i miljøet: ${missing.join(", ")}`);
    return NextResponse.redirect(new URL("/profil?strava=ikke-satt-opp", request.url));
  }
  const state = crypto.randomUUID();
  const res = NextResponse.redirect(authorizeUrl(request.nextUrl.origin, state));
  res.cookies.set("strava_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/strava" });
  return res;
}
