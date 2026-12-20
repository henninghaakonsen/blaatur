import { Suspense } from "react";
import { headers } from "next/headers";
import { getTripContext } from "@/lib/trip";
import { CopyLink } from "@/components/copy-link";
import { removeMember, rotateInvite, setMemberRole, updateTrip } from "../actions";

export default function CrewPage(props: PageProps<"/tur/[id]/gjengen">) {
  return <Suspense fallback={<div className="card h-40 animate-pulse" />}><Crew params={props.params} /></Suspense>;
}

type Member = { user_id: string; role: "organizer" | "participant"; profiles: { display_name: string; avatar_url: string | null } };

async function Crew({ params }: { params: PageProps<"/tur/[id]/gjengen">["params"] }) {
  const { id } = await params;
  const { supabase, user, trip, isOrganizer } = await getTripContext(id);
  const { data: members } = await supabase.from("trip_members").select("user_id, role, profiles(display_name, avatar_url)")
    .eq("trip_id", id).order("joined_at").returns<Member[]>();
  const { data: invites } = isOrganizer
    ? await supabase.from("trip_invites").select("code, role").eq("trip_id", id)
    : { data: [] as { code: string; role: string }[] };
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;

  return (
    <>
      <section className="card">
        <h2 className="h2">Med på turen ({members?.length ?? 0})</h2>
        <ul className="mt-2 flex flex-col divide-y divide-slate-100">
          {(members ?? []).map((m) => (
            <li key={m.user_id} className="flex items-center gap-3 py-2">
              {m.profiles.avatar_url
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={m.profiles.avatar_url} alt="" className="h-8 w-8 rounded-full" referrerPolicy="no-referrer" />
                : <span className="grid h-8 w-8 place-items-center rounded-full bg-fjord-100 text-sm font-semibold">{m.profiles.display_name.slice(0, 1)}</span>}
              <span className="flex-1">{m.profiles.display_name}{m.user_id === user.id && " (deg)"}</span>
              <span className="muted">{m.role === "organizer" ? "Arrangør" : "Deltaker"}</span>
              {isOrganizer && m.user_id !== user.id && (
                <>
                  <form action={setMemberRole.bind(null, id, m.user_id, m.role === "organizer" ? "participant" : "organizer")}>
                    <button className="btn-ghost text-xs">{m.role === "organizer" ? "Gjør til deltaker" : "Gjør til arrangør"}</button>
                  </form>
                  <form action={removeMember.bind(null, id, m.user_id)}><button className="muted hover:text-red-600" aria-label="Fjern">✕</button></form>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isOrganizer && (
        <>
          <section className="card flex flex-col gap-4">
            <h2 className="h2">Invitasjoner</h2>
            {(["participant", "organizer"] as const).map((role) => {
              const inv = invites?.find((i) => i.role === role);
              if (!inv) return null;
              return (
                <div key={role}>
                  <p className="label">{role === "participant" ? "Lenke for deltakere" : "Lenke for medarrangører (gir tilgang til alt!)"}</p>
                  <div className="flex gap-2">
                    <CopyLink url={`${origin}/bli-med/${inv.code}`} />
                    <form action={rotateInvite.bind(null, id, role)}><button className="btn-ghost" title="Lag ny lenke, den gamle slutter å virke">Ny</button></form>
                  </div>
                </div>
              );
            })}
          </section>

          <section className="card">
            <h2 className="h2 mb-3">Innstillinger for turen</h2>
            <form action={updateTrip.bind(null, id)} className="grid gap-3">
              <div><label className="label">Navn</label><input name="name" defaultValue={trip.name} className="input" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Fra</label><input type="date" name="starts_on" defaultValue={trip.starts_on} className="input" /></div>
                <div><label className="label">Til</label><input type="date" name="ends_on" defaultValue={trip.ends_on} className="input" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Treningen teller fra</label><input type="date" name="training_starts_on" defaultValue={trip.training_starts_on} className="input" /></div>
                <div><label className="label">Ukesmål per person (km)</label><input name="weekly_goal_km" inputMode="decimal" defaultValue={trip.weekly_goal_km ?? ""} className="input" /></div>
              </div>
              <button className="btn">Lagre</button>
            </form>
          </section>
        </>
      )}

      <form action={removeMember.bind(null, id, user.id)} className="text-center">
        <button className="muted underline hover:text-red-600">Forlat turen</button>
      </form>
    </>
  );
}
