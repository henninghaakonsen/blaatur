import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { NEXT_COOKIE, pickNext } from "@/lib/util";
import { createLogger, errorCode } from "@/lib/log";

const log = createLogger("auth");

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const next = pickNext(params.get("next"), request.cookies.get(NEXT_COOKIE)?.value);
  const fail = (grunn: string) => {
    const url = new URL("/", request.url);
    url.search = `?feil=innlogging&grunn=${grunn}${next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`;
    return NextResponse.redirect(url);
  };
  const go = (to: string) => {
    const res = NextResponse.redirect(new URL(to, request.url));
    res.cookies.delete(NEXT_COOKIE);
    return res;
  };

  // Google eller Supabase sendte oss tilbake med en feil (f.eks. avbrutt innlogging).
  if (params.get("error")) {
    // error_description utelates: den kan inneholde innloggingskoden fra Google.
    log.warn({ reason: errorCode(params.get("error")), errorCode: errorCode(params.get("error_code")) }, "Innloggingen kom tilbake med en feil");
    return fail(params.get("error") === "access_denied" ? "avbrutt" : "leverandor");
  }
  if (!code) {
    log.warn("Innloggingen kom tilbake uten kode");
    return fail("mangler-kode");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (!error) {
    log.info({ userId: data.user.id }, "Bruker logget inn");
    return go(next);
  }

  log.error({ err: error }, "Innloggingen kunne ikke fullføres");
  // PKCE-nøkkelen ligger i en cookie i nettleseren som startet innloggingen. Mangler den, ble
  // innloggingen avsluttet i en annen nettleser eller på et annet domene (f.eks. www vs. uten www).
  const verifier = /verifier|pkce/i.test(`${error.code} ${error.message}`) || error.code === "flow_state_not_found";
  return fail(verifier ? "annen-nettleser" : "ukjent");
}
