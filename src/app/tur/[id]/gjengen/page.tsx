import { Suspense } from "react";
import { headers } from "next/headers";
import { getTripContext, requireUser } from "@/lib/trip";
import { SubmitButton } from "@/components/pending";
import { Avatar, PageTitle } from "@/components/ui";
import { CopyLink } from "@/components/copy-link";
import { removeMember, rotateInvite, setMemberRole, updateTrip } from "../actions";

export default function CrewPage(props: PageProps<"/tur/[id]/gjengen">) {
  return <Suspense fallback={<div className="skeleton h-40" />}><Crew params={props.params} /></Suspense>;
}

type Member = { user_id: string; role: "organizer" | "participant"; profiles: { display_name: string; avatar_url: string | null } };

async function Crew({ params }: { params: PageProps<"/tur/[id]/gjengen">["params"] }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  // RLS gir bare arrangører invitasjonskoden.
  const [{ trip, isOrganizer, isPreview }, { data: members }, { data: participantInvite }] = await Promise.all([
    getTripContext(id),
    supabase.from("trip_members").select("user_id, role, profiles(display_name, avatar_url)")
      .eq("trip_id", id).order("joined_at").returns<Member[]>(),
    supabase.from("trip_invites").select("code").eq("trip_id", id).maybeSingle(),
  ]);
  const organizerCount = (members ?? []).filter((m) => m.role === "organizer").length;
  const lastOrganizer = isOrganizer && organizerCount <= 1;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;

  return (
    <>
      <PageTitle title="Gjengen" sub={`${members?.length ?? 0} er med på turen`} />
      <section className="card">
        <h2 className="sr-only">Med på turen</h2>
        <ul className="flex flex-col divide-y divide-fjord-100">
          {(members ?? []).map((m) => (
            <li key={m.user_id} className="flex items-center gap-3 py-2.5">
              <Avatar name={m.profiles.display_name} url={m.profiles.avatar_url} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{m.profiles.display_name}{m.user_id === user.id && <span className="font-normal text-slate-600"> (deg)</span>}</p>
                <p className={`chip mt-0.5 ${m.role === "organizer" ? "bg-sun-300/50 text-fjord-950" : "bg-fjord-50 text-fjord-700"}`}>{m.role === "organizer" ? "Arrangør" : "Deltaker"}</p>
              </div>
              {isOrganizer && m.user_id !== user.id && (
                <>
                  <form action={setMemberRole.bind(null, id, m.user_id, m.role === "organizer" ? "participant" : "organizer")}>
                    <SubmitButton className="btn-ghost text-xs">{m.role === "organizer" ? "Gjør til deltaker" : "Gjør til arrangør"}</SubmitButton>
                  </form>
                  <form action={removeMember.bind(null, id, m.user_id)}><SubmitButton icon className="btn-icon" aria-label="Fjern" pendingLabel="Fjerner …">✕</SubmitButton></form>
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
            {participantInvite && (
              <div>
                <p className="label">Lenke for deltakere</p>
                <div className="flex gap-2">
                  <CopyLink url={`${origin}/bli-med/${participantInvite.code}`} />
                  <form action={rotateInvite.bind(null, id)}><SubmitButton icon className="btn-ghost" title="Lag ny lenke, den gamle slutter å virke" pendingLabel="Lager ny lenke …">Ny</SubmitButton></form>
                </div>
              </div>
            )}
            <p className="muted text-sm">Alle blir med som deltakere. Vil du ha med en medarrangør, trykker du «Gjør til arrangør» på personen i lista over.</p>
          </section>

          <section className="card">
            <h2 className="h2 mb-3">Innstillinger for turen</h2>
            <form action={updateTrip.bind(null, id)} className="grid gap-3">
              <div><label className="label">Navn</label><input name="name" defaultValue={trip.name} className="input" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Fra</label><input type="date" name="starts_on" defaultValue={trip.starts_on} className="input" /></div>
                <div><label className="label">Til</label><input type="date" name="ends_on" defaultValue={trip.ends_on} className="input" /></div>
              </div>
              <SubmitButton className="btn">Lagre</SubmitButton>
            </form>
          </section>
        </>
      )}

      {isPreview ? (
        <p className="muted text-center text-sm">Deltakerne ser «Forlat turen» her. Den er slått av i visningen, så du ikke forlater turen på ordentlig.</p>
      ) : lastOrganizer ? (
        <p className="muted text-center text-sm">Du er eneste arrangør. Gjør noen andre til arrangør før du forlater turen.</p>
      ) : (
        <form action={removeMember.bind(null, id, user.id)} className="text-center">
          <SubmitButton className="muted inline-flex items-center gap-2 underline hover:text-red-600" pendingLabel="Forlater turen …">Forlat turen</SubmitButton>
        </form>
      )}
    </>
  );
}
