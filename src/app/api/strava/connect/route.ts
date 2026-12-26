import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { authorizeUrl } from "@/lib/strava";
import { missingEnv, STRAVA_ENV } from "@/lib/env";
import { createLogger } from "@/lib/log";

const log = createLogger("strava");

export async function GET(request: NextRequest) {
  const { user } = await getUser();
  if (!user) return NextResponse.redirect(new URL("/", request.url));
  // Uten nøklene ville Strava fått client_id=undefined. Si fra i stedet, og logg hva som mangler.
  const missing = missingEnv(STRAVA_ENV);
  if (missing.length) {
    log.error({ missing }, "Strava er ikke satt opp, det mangler miljøvariabler");
    return NextResponse.redirect(new URL("/profil?strava=ikke-satt-opp", request.url));
  }
  const state = crypto.randomUUID();
  const res = NextResponse.redirect(authorizeUrl(request.nextUrl.origin, state));
  res.cookies.set("strava_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/strava" });
  log.info({ userId: user.id }, "Sender brukeren til Strava for å godkjenne");
  return res;
}
