import Link from "next/link";
import { Suspense } from "react";
import { getUser } from "@/lib/supabase/server";
import { Empty, Mountains } from "@/components/ui";
import { GoogleLogin } from "@/components/google-login";
import { LogoutButton } from "@/components/logout-button";
import { InstallBanner } from "@/components/install-guide";
import { createTrip, joinTrip } from "./actions";
import { daysUntil, fmtDate, safeNext } from "@/lib/util";

export default function Home(props: PageProps<"/">) {
  return (
    <div className="min-h-full pb-28">
      <header className="relative overflow-hidden bg-gradient-to-b from-fjord-950 via-fjord-900 to-fjord-700 pb-16 pt-[max(env(safe-area-inset-top),2.5rem)] text-white">
        <Mountains className="absolute inset-x-0 bottom-0 h-24 w-full text-fjord-950" />
        <div className="absolute right-8 top-8 h-14 w-14 rounded-full bg-sun-400 opacity-90" aria-hidden />
        <div className="relative mx-auto max-w-xl px-5">
          <p className="eyebrow text-sun-300">Blåtur</p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-tight tracking-tight">Hemmelig tur.<br />Felles trening.</h1>
        </div>
      </header>
      <main className="relative mx-auto -mt-8 flex max-w-xl flex-col gap-4 px-4">
        <Suspense fallback={<div className="card h-40 animate-pulse" />}>
          <HomeContent searchParams={props.searchParams} />
        </Suspense>
        <footer className="text-center">
          <Link href="/personvern" className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-fjord-700 underline underline-offset-2">Personvern</Link>
        </footer>
      </main>
    </div>
  );
}

type TripRow = { role: "organizer" | "participant"; trips: { id: string; name: string; starts_on: string; ends_on: string } };

async function HomeContent({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const sp = await searchParams;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return (
      <section className="card flex flex-col gap-3">
        <p>Innlogging er ikke satt opp ennå. Du kan likevel prøve hvordan appen fungerer:</p>
        <Link href="/demo" className="btn">🧪 Åpne demoen</Link>
      </section>
    );
  }
  const { supabase, user } = await getUser();

  if (!user) {
    return (
      <section className="card flex flex-col gap-4">
        <ul className="flex flex-col gap-3 text-sm">
          <li className="flex gap-3"><span className="text-xl">🤫</span><span><b>Arrangørene</b> legger plan, aktiviteter og pakkeliste. Ingen andre ser det.</span></li>
          <li className="flex gap-3"><span className="text-xl">🔍</span><span><b>Hint</b> slippes litt etter litt, med varsel på mobilen.</span></li>
          <li className="flex gap-3"><span className="text-xl">🏃</span><span><b>Treningen</b> fra Strava samles i en felles toppliste.</span></li>
        </ul>
        <p className="muted">Logg inn for å se turene du er med på, følge treningen til gjengen og få hint når arrangørene slipper dem.</p>
        {sp.utlogget && <p className="rounded-2xl bg-fjord-50 px-4 py-3 text-sm font-medium text-fjord-800">Du er logget ut.</p>}
        {sp.feil && <LoginError reason={typeof sp.grunn === "string" ? sp.grunn : undefined} />}
        <GoogleLogin next={safeNext(typeof sp.next === "string" ? sp.next : "/")} />
        <Link href="/demo" className="btn-ghost py-3">🧪 Prøv demoen uten å logge inn</Link>
      </section>
    );
  }

  const { data } = await supabase
    .from("trip_members")
    .select("role, trips(id, name, starts_on, ends_on)")
    .eq("user_id", user.id)
    .returns<TripRow[]>();
  const trips = (data ?? []).sort((a, b) => a.trips.starts_on.localeCompare(b.trips.starts_on));

  return (
    <>
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between rounded-3xl bg-white px-5 py-3 shadow-sm">
          <h2 className="h2">Turene dine</h2>
          <div className="flex gap-2"><Link href="/installer" className="btn-ghost" aria-label="Installer appen">📲</Link><Link href="/profil" className="btn-ghost">⚙️ Profil og varsler</Link></div>
        </div>
        {trips.length === 0 && <div className="card"><Empty icon="🧭">Du er ikke med på noen tur ennå. Bli med via en kode, eller lag en ny.</Empty></div>}
        {trips.map(({ role, trips: t }) => {
          const d = daysUntil(t.starts_on);
          return (
            <Link key={t.id} href={`/tur/${t.id}`} className="card card-link flex items-center gap-4">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-fjord-500 to-fjord-800 text-2xl">🏔️</span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg font-bold">{t.name}</p>
                <p className="muted">{fmtDate(t.starts_on, { day: "numeric", month: "short" })} – {fmtDate(t.ends_on, { day: "numeric", month: "short", year: "numeric" })}</p>
                <span className={`chip mt-1 ${role === "organizer" ? "bg-sun-300/50 text-fjord-950" : "bg-fjord-50 text-fjord-700"}`}>{role === "organizer" ? "Arrangør" : "Deltaker"}</span>
              </div>
              {d >= 0 && <p className="text-right"><span className="block font-display text-3xl font-bold text-fjord-600">{d}</span><span className="text-xs font-semibold text-slate-600">dager</span></p>}
            </Link>
          );
        })}
      </section>

      <section className="card">
        <h2 className="h2 mb-3">Bli med på en tur</h2>
        <form action={joinTrip} className="flex gap-2">
          <input name="code" required placeholder="Invitasjonskode" className="input" />
          <button className="btn shrink-0 whitespace-nowrap">Bli med</button>
        </form>
      </section>

      <details className="card group">
        <summary className="flex cursor-pointer items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-sun-300/60 text-xl transition group-open:rotate-45">+</span>
          <span className="h2">Arranger en ny tur</span>
        </summary>
        <form action={createTrip} className="mt-4 grid gap-3">
          <div><label className="label">Navn</label><input name="name" required defaultValue="Blåtur 2027" className="input" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Fra</label><input type="date" name="starts_on" required defaultValue="2027-09-16" className="input" /></div>
            <div><label className="label">Til</label><input type="date" name="ends_on" required defaultValue="2027-09-19" className="input" /></div>
          </div>
          <button className="btn">Opprett tur</button>
          <p className="muted">Du blir arrangør. Etterpå får du én lenke til deltakere og én til medarrangører, og kan legge til sidequests.</p>
        </form>
      </details>

      <section className="card">
        <LogoutButton email={user.email} />
      </section>
      <InstallBanner />
    </>
  );
}

const LOGIN_ERRORS: Record<string, string> = {
  avbrutt: "Innloggingen ble avbrutt. Prøv igjen når du er klar.",
  "annen-nettleser": "Innloggingen ble fullført i en annen nettleser eller app enn den du startet i. Åpne Blåtur i Safari eller Chrome (ikke inne i Messenger, Snapchat o.l.) og prøv igjen derfra.",
  leverandor: "Google avviste innloggingen. Prøv igjen, eller åpne siden i Safari eller Chrome.",
};

function LoginError({ reason }: { reason?: string }) {
  return (
    <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
      {(reason && LOGIN_ERRORS[reason]) ?? "Innloggingen feilet. Prøv igjen."}
    </p>
  );
}
