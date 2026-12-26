import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createLogger } from "@/lib/log";

const log = createLogger("auth");

// Logger ut: avslutter sesjonen hos Supabase og sletter alle sesjonscookies eksplisitt,
// slik at man er logget ut i denne nettleseren selv om kallet til Supabase feiler.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const userId = await supabase.auth.getClaims().then(({ data }) => data?.claims.sub, () => undefined);
  const { error } = await supabase.auth.signOut({ scope: "local" }).catch((e: unknown) => ({ error: e }));
  if (error) log.warn({ err: error, userId }, "Supabase kunne ikke avslutte sesjonen. Brukeren logges ut i nettleseren likevel");
  else log.info({ userId }, "Bruker logget ut");
  const response = NextResponse.redirect(new URL("/?utlogget=1", request.url), { status: 303 });
  for (const { name } of request.cookies.getAll()) {
    if (name.startsWith("sb-")) response.cookies.set(name, "", { path: "/", maxAge: 0 });
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}
