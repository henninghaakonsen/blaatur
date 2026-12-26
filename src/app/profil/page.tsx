import { Suspense } from "react";
import Link from "next/link";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { deleteAccount, memberships } from "@/lib/account";
import { confirmed, deletionBlockers, DELETE_CONFIRM_WORD } from "@/lib/account-rules";
import { createAdminClient, getSessionUser, getUser } from "@/lib/supabase/server";
import { PushToggle } from "@/components/push-toggle";
import { PoweredByStrava } from "@/components/strava";
import { BACK_LINK, Chevron, PageTitle, TopBar } from "@/components/ui";
import { LogoutButton } from "@/components/logout-button";
import { InstallBanner } from "@/components/install-guide";
import { fmtDate } from "@/lib/util";
import { createLogger } from "@/lib/log";

const log = createLogger("account");

const MESSAGES: Record<string, string> = {
  koblet: "Strava er koblet til! Vi henter øktene dine nå, det kan ta et minutt.",
  avbrutt: "Strava-koblingen ble avbrutt.",
  feil: "Noe gikk galt med Strava-koblingen. Prøv igjen.",
  "mangler-tilgang": "Du må gi tilgang til å lese aktiviteter for at øktene skal komme inn.",
  frakoblet: "Strava er koblet fra, og øktene derfra er slettet.",
  "ikke-satt-opp": "Strava-koblingen er ikke satt opp ennå. Si fra til arrangøren.",
};

async function removeAccount(f: FormData) {
  "use server";
  const { supabase, user } = await getUser();
  if (!user) redirect("/");
  if (!confirmed(f.get("confirm"))) redirect("/profil?slett=bekreft#slett");
  const result = await deleteAccount(user.id);
  if (!result.deleted) redirect("/profil?slett=arrangor#slett");
  await supabase.auth.signOut();
  redirect("/?slettet=1");
}

async function saveName(f: FormData) {
  "use server";
  const { supabase, user } = await getUser();
  if (!user) return;
  const { error } = await supabase.from("profiles").update({ display_name: String(f.get("display_name") ?? "").trim() }).eq("id", user.id);
  if (error) log.error({ err: error, userId: user.id }, "Navnet kunne ikke endres");
  else log.info({ userId: user.id }, "Navnet er endret");
  refresh();
}

async function setShareStrava(share: boolean) {
  "use server";
  const { supabase, user } = await getUser();
  if (!user) return;
  const { error } = await supabase.from("profiles").update({ share_strava: share, share_strava_at: share ? new Date().toISOString() : null }).eq("id", user.id);
  if (error) log.error({ err: error, userId: user.id, share }, "Deling av Strava-økter kunne ikke endres");
  else log.info({ userId: user.id, share }, "Deling av Strava-økter er endret");
  refresh();
}

export default function ProfilePage(props: PageProps<"/profil">) {
  return (
    <div className="min-h-full pb-28">
      <TopBar maxWidth="max-w-xl" back={<Link href="/" className={BACK_LINK}><Chevron direction="left" className="text-slate-600" /> Alle turer</Link>} />
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-5 pt-3">
        <PageTitle title="Profil og varsler" />
        <Suspense fallback={<div className="skeleton h-40" />}>
          <Profile searchParams={props.searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Profile({ searchParams }: { searchParams: PageProps<"/profil">["searchParams"] }) {
  const sp = await searchParams;
  const { supabase, user } = await getSessionUser();
  if (!user) return null;
  const [{ data: profile }, { data: strava }, mine] = await Promise.all([
    supabase.from("profiles").select("display_name, share_strava").eq("id", user.id).single(),
    // Token-tabellen er stengt for klienter; vi leser bare om koblingen finnes.
    createAdminClient().from("strava_accounts").select("athlete_id, connected_at").eq("user_id", user.id).maybeSingle(),
    memberships(user.id),
  ]);
  const msg = typeof sp.strava === "string" ? MESSAGES[sp.strava] : null;
  const blockers = deletionBlockers(mine);

  return (
    <>
      {msg && <p role="status" className="rounded-3xl bg-sun-100 px-5 py-4 text-sm font-medium text-fjord-950 shadow-sm">{msg}</p>}
      <section className="card">
        <h2 className="h2 mb-3">Navn</h2>
        <form action={saveName} className="flex gap-2">
          <input name="display_name" defaultValue={profile?.display_name ?? ""} className="input" />
          <button className="btn">Lagre</button>
        </form>
      </section>

      <section className="card flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="h2">Strava</h2>
          <PoweredByStrava />
        </div>
        {strava ? (
          <>
            <p>✅ Koblet til siden {fmtDate(strava.connected_at)}. Nye økter dukker opp automatisk.</p>
            <p className="muted">Økter du har satt til «Bare meg» på Strava hentes ikke.</p>
            <div className="rounded-2xl bg-fjord-50 p-4">
              {profile?.share_strava ? (
                <form action={setShareStrava.bind(null, false)} className="flex items-center justify-between gap-3">
                  <span className="text-sm">✅ Du deler Strava-øktene dine med de som er med på samme tur.</span>
                  <button className="btn-ghost whitespace-nowrap">Slutt å dele</button>
                </form>
              ) : (
                <form action={setShareStrava.bind(null, true)} className="flex flex-col gap-2">
                  <span className="text-sm">Strava-øktene dine vises foreløpig bare for deg. Vil du at gjengen på turene dine skal se dem i feeden og topplisten?</span>
                  <button className="btn">Del Strava-øktene mine med gjengen</button>
                </form>
              )}
            </div>
            <form action="/api/strava/disconnect" method="post"><button className="btn-ghost">Koble fra Strava</button><p className="muted mt-1 text-sm">Øktene fra Strava slettes da fra Blåtur.</p></form>
          </>
        ) : (
          <>
            <p>Koble til Strava, så løser øktene dine treningsoppgavene i sidequestene automatisk.</p>
            <a href="/api/strava/connect" aria-label="Connect with Strava" className="self-start">
              {/* Offisiell knapp fra Strava (developers.strava.com/guidelines), 48 px høy, ikke endret. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/strava/btn_strava_connect_with_orange.svg" alt="Connect with Strava" height={48} className="h-12 w-auto" />
            </a>
            <p className="muted">Du kan også registrere økter manuelt i en sidequest med treningsoppgaver.</p>
          </>
        )}
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="h2">Varsler</h2>
        <p className="muted">Få beskjed når arrangørene slipper hint, når gjengen trener, og en ukesoppsummering.</p>
        <PushToggle />
        <Link href="/installer" className="text-sm font-semibold text-fjord-600 underline">📲 Slik installerer du appen og slår på varsler</Link>
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="h2">Konto</h2>
        <LogoutButton email={user.email} />
      </section>

      <details id="slett" className="card group" open={typeof sp.slett === "string"}>
        <summary className="cursor-pointer font-semibold text-red-700">Slett kontoen min</summary>
        <div className="mt-3 flex flex-col gap-3 text-sm">
          <p>Dette sletter profilen din, medlemskapene på turene, alle øktene dine, Strava-koblingen (vi trekker også tilbake tilgangen hos Strava), varslingsadressene og oppgavene du har klart. Turer du er alene på, slettes også. Det kan ikke angres.</p>
          {blockers.length > 0 ? (
            <p className="rounded-2xl bg-sun-300/50 px-4 py-3 font-medium text-fjord-950">
              Du er eneste arrangør på {blockers.map((b) => b.trip_name).join(", ")}. Gjør noen andre til arrangør under Gjengen først, så kan du slette kontoen.
            </p>
          ) : (
            <form action={removeAccount} className="flex flex-col gap-2">
              <label className="label" htmlFor="confirm">Skriv {DELETE_CONFIRM_WORD} for å bekrefte</label>
              <input id="confirm" name="confirm" required autoComplete="off" className="input" />
              {sp.slett === "bekreft" && <p role="alert" className="font-medium text-red-700">Skriv {DELETE_CONFIRM_WORD} i feltet for å slette kontoen.</p>}
              <button className="btn bg-red-600 hover:bg-red-700">Slett kontoen og alle dataene mine</button>
            </form>
          )}
        </div>
      </details>
      <InstallBanner />
    </>
  );
}
