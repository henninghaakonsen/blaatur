import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/util";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const next = safeNext(params.get("next"));
  const fail = (grunn: string) => {
    const url = new URL("/", request.url);
    url.search = `?feil=innlogging&grunn=${grunn}${next !== "/" ? `&next=${encodeURIComponent(next)}` : ""}`;
    return NextResponse.redirect(url);
  };

  // Google eller Supabase sendte oss tilbake med en feil (f.eks. avbrutt innlogging).
  if (params.get("error")) {
    console.error("OAuth-feil:", params.get("error"), params.get("error_description"));
    return fail(params.get("error") === "access_denied" ? "avbrutt" : "leverandor");
  }
  if (!code) return fail("mangler-kode");

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (!error) return NextResponse.redirect(new URL(next, request.url));

  console.error("exchangeCodeForSession feilet:", error.code, error.message);
  // PKCE-nøkkelen ligger i en cookie i nettleseren som startet innloggingen. Mangler den, ble
  // innloggingen avsluttet i en annen nettleser eller på et annet domene (f.eks. www vs. uten www).
  const verifier = /verifier|pkce/i.test(`${error.code} ${error.message}`) || error.code === "flow_state_not_found";
  return fail(verifier ? "annen-nettleser" : "ukjent");
}
