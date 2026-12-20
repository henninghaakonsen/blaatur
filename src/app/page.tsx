import Link from "next/link";
import { Suspense } from "react";
import { getUser } from "@/lib/supabase/server";
import { GoogleLogin } from "@/components/google-login";
import { createTrip, joinTrip } from "./actions";
import { daysUntil, fmtDate, safeNext } from "@/lib/util";

export default function Home(props: PageProps<"/">) {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-10">
      <header>
        <p className="text-sm font-semibold uppercase tracking-widest text-fjord-500">Blåtur</p>
        <h1 className="h1 text-3xl">Hemmelig tur. Felles trening.</h1>
      </header>
      <Suspense fallback={<div className="card animate-pulse h-40" />}>
        <HomeContent searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

type TripRow = { role: "organizer" | "participant"; trips: { id: string; name: string; starts_on: string; ends_on: string } };

async function HomeContent({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const sp = await searchParams;
  const { supabase, user } = await getUser();

  if (!user) {
    return (
      <section className="card flex flex-col gap-4">
        <p>Logg inn for å se turene du er med på, følge treningen til gjengen og få hint når arrangørene slipper dem.</p>
        {sp.feil && <p className="text-sm text-red-600">Innloggingen feilet. Prøv igjen.</p>}
        <GoogleLogin next={safeNext(typeof sp.next === "string" ? sp.next : "/")} />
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
        <div className="flex items-center justify-between">
          <h2 className="h2">Turene dine</h2>
          <Link href="/profil" className="btn-ghost">Profil og varsler</Link>
        </div>
        {trips.length === 0 && <p className="muted">Du er ikke med på noen tur ennå. Bli med via en kode, eller lag en ny.</p>}
        {trips.map(({ role, trips: t }) => {
          const d = daysUntil(t.starts_on);
          return (
            <Link key={t.id} href={`/tur/${t.id}`} className="card flex items-center justify-between hover:ring-fjord-500">
              <div>
                <p className="font-semibold">{t.name}</p>
                <p className="muted">{fmtDate(t.starts_on)} til {fmtDate(t.ends_on)} · {role === "organizer" ? "Arrangør" : "Deltaker"}</p>
              </div>
              {d >= 0 && <p className="text-right"><span className="block text-2xl font-bold text-fjord-600">{d}</span><span className="muted">dager</span></p>}
            </Link>
          );
        })}
      </section>

      <section className="card">
        <h2 className="h2 mb-3">Bli med på en tur</h2>
        <form action={joinTrip} className="flex gap-2">
          <input name="code" required placeholder="Invitasjonskode" className="input" />
          <button className="btn">Bli med</button>
        </form>
      </section>

      <details className="card">
        <summary className="h2 cursor-pointer">Arranger en ny tur</summary>
        <form action={createTrip} className="mt-4 grid gap-3">
          <div><label className="label">Navn</label><input name="name" required defaultValue="Blåtur 2027" className="input" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Fra</label><input type="date" name="starts_on" required defaultValue="2027-09-16" className="input" /></div>
            <div><label className="label">Til</label><input type="date" name="ends_on" required defaultValue="2027-09-19" className="input" /></div>
          </div>
          <div><label className="label">Treningen teller fra</label><input type="date" name="training_starts_on" className="input" /></div>
          <button className="btn">Opprett tur</button>
          <p className="muted">Du blir arrangør. Etterpå får du én lenke til deltakere og én til medarrangører.</p>
        </form>
      </details>

      <form action="/auth/logout" method="post" className="text-center">
        <button className="muted underline">Logg ut ({user.email})</button>
      </form>
    </>
  );
}
