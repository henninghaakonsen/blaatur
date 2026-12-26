import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import { createLogger } from "@/lib/log";
import { PAGE_HEADER, pageInfo } from "@/lib/page-info";
import { PREVIEW_COOKIE, previewedTrip, previewHeaders } from "@/lib/preview";
import { loggedFetch } from "@/lib/supabase/logged-fetch";

const log = createLogger("page");

/** Turen arrangøren ser som deltaker akkurat nå, eller null. */
export async function getPreviewedTrip() {
  return previewedTrip((await cookies()).get(PREVIEW_COOKIE)?.value);
}

/**
 * Supabase-klient som kjører som innlogget bruker (RLS gjelder). Er deltakervisningen på, får brukeren bare det en deltaker
 * får på den turen. `preview` overstyrer hvilken tur det gjelder.
 */
export async function createClient(preview?: string) {
  await connection(); // alltid per forespørsel, aldri forhåndsrendret
  const cookieStore = await cookies();
  const previewed = preview ?? await getPreviewedTrip();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: loggedFetch("user"), headers: previewHeaders(previewed) },
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookiesToSet) => {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Kalt fra en Server Component: proxy.ts tar seg av fornying av sesjonen.
          }
        },
      },
    },
  );
}

/** Service role-klient. KUN for server-kode som Strava-webhook og varsler. Omgår RLS. */
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: loggedFetch("system") } },
  );
}

/**
 * Innlogget bruker for sider som bare leser. Signaturen på tokenet sjekkes lokalt, og svaret deles av layout og side i
 * samme forespørsel. Et tilbaketrukket token godtas til det utløper, akkurat som i RLS. Alt som endrer data bruker getUser.
 * Kjører én gang per sidevisning (cache), så visningen logges her.
 */
export const getSessionUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const path = (await headers()).get(PAGE_HEADER);
  if (path) log.info({ ...pageInfo(path), userId: claims?.sub, loggedIn: Boolean(claims) }, "Side vist");
  return { supabase, user: claims ? { id: claims.sub, email: claims.email } : null };
});

/** Innlogget bruker, bekreftet av Supabase Auth med et nettverkskall. For handlinger og API-ruter. */
export async function getUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user };
}
