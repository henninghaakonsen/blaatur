import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { demoAccess } from "@/lib/demo-access";
import { createLogger } from "@/lib/log";
import { loggedFetch } from "@/lib/supabase/logged-fetch";
import { PAGE_HEADER, pageInfo } from "@/lib/page-info";

const log = createLogger("page");

// Fornyer Supabase-sesjonen på hver forespørsel og sender uinnloggede til forsiden.
export async function proxy(request: NextRequest) {
  // Demoen ligger bak en hemmelig sti (DEMO_SECRET) og trenger verken innlogging eller Supabase.
  const demo = demoAccess(request.nextUrl.pathname, process.env.DEMO_SECRET, process.env.NODE_ENV === "development");
  if (demo.kind === "block") return new NextResponse("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  if (demo.kind === "rewrite") {
    const res = NextResponse.rewrite(new URL(demo.to, request.url));
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Referrer-Policy", "no-referrer"); // den hemmelige stien skal ikke lekke til andre nettsteder
    return res;
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return NextResponse.next();
  // Hvis Supabase ikke godtar redirect-adressen vi ba om, sender den brukeren til «Site URL» med
  // ?code=… i stedet for til /auth/callback. Send koden videre, så innloggingen fullføres likevel.
  const code = request.nextUrl.searchParams.get("code");
  if (code && request.nextUrl.pathname !== "/auth/callback") {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    url.search = `?code=${encodeURIComponent(code)}`;
    return NextResponse.redirect(url);
  }
  request.headers.set(PAGE_HEADER, request.nextUrl.pathname); // leses av getSessionUser, som logger sidevisningen
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: loggedFetch("user") }, // viser om fornying av sesjonen feiler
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
  // getClaims fornyer sesjonen ved behov og sjekker signaturen lokalt, uten et kall til Supabase per forespørsel.
  // Med eldre, symmetriske nøkler (HS256) faller den selv tilbake til getUser.
  const { data } = await supabase.auth.getClaims();

  const path = request.nextUrl.pathname;
  const isProtected = path.startsWith("/tur") || path.startsWith("/profil") || path.startsWith("/bli-med");
  if (!data?.claims && isProtected) {
    log.info(pageInfo(path), "Ikke innlogget, sendt til innloggingen");
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/|sw.js|manifest.webmanifest|icons/|oppstart/|favicon.ico).*)"],
};
