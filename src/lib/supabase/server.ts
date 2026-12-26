import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";

/** Supabase-klient som kjører som innlogget bruker (RLS gjelder). */
export async function createClient() {
  await connection(); // alltid per forespørsel, aldri forhåndsrendret
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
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
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

/**
 * Innlogget bruker for sider som bare leser. Signaturen på tokenet sjekkes lokalt, og svaret deles av layout og side i
 * samme forespørsel. Et tilbaketrukket token godtas til det utløper, akkurat som i RLS. Alt som endrer data bruker getUser.
 */
export const getSessionUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  return { supabase, user: claims ? { id: claims.sub, email: claims.email } : null };
});

/** Innlogget bruker, bekreftet av Supabase Auth med et nettverkskall. For handlinger og API-ruter. */
export async function getUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user };
}
