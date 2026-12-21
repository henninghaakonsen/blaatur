import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Fornyer Supabase-sesjonen på hver forespørsel og sender uinnloggede til forsiden.
export async function proxy(request: NextRequest) {
  // Demoen trenger verken innlogging eller Supabase, og skal virke før noe er satt opp.
  if (request.nextUrl.pathname.startsWith("/demo") || !process.env.NEXT_PUBLIC_SUPABASE_URL) return NextResponse.next();
  // Hvis Supabase ikke godtar redirect-adressen vi ba om, sender den brukeren til «Site URL» med
  // ?code=… i stedet for til /auth/callback. Send koden videre, så innloggingen fullføres likevel.
  const code = request.nextUrl.searchParams.get("code");
  if (code && request.nextUrl.pathname !== "/auth/callback") {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    url.search = `?code=${encodeURIComponent(code)}`;
    return NextResponse.redirect(url);
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  const { data } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isProtected = path.startsWith("/tur") || path.startsWith("/profil") || path.startsWith("/bli-med");
  if (!data.user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/|sw.js|manifest.webmanifest|icons/|favicon.ico).*)"],
};
