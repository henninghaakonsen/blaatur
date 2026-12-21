import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Logger ut: avslutter sesjonen hos Supabase og sletter alle sesjonscookies eksplisitt,
// slik at man er logget ut i denne nettleseren selv om kallet til Supabase feiler.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  const response = NextResponse.redirect(new URL("/?utlogget=1", request.url), { status: 303 });
  for (const { name } of request.cookies.getAll()) {
    if (name.startsWith("sb-")) response.cookies.set(name, "", { path: "/", maxAge: 0 });
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
}
