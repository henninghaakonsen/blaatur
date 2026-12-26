import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { DeleteSection } from "@/components/delete-section";
import { OrganizerOnly } from "@/components/organizer-only";
import { PeriodFields } from "@/components/period-fields";
import { PageTitle } from "@/components/ui";
import { osloToday } from "@/lib/payments";
import type { Sidequest } from "@/lib/sidequests";
import { getTripContext } from "@/lib/trip";
import { deleteGroup, saveGroup } from "../../../actions";

type P = PageProps<"/tur/[id]/sidequests/gruppe/[gid]">;

export default function GroupFormPage(props: P) {
  return <Suspense fallback={<div className="skeleton h-40" />}><GroupForm params={props.params} /></Suspense>;
}

/** Ny gruppe når adressen slutter på «ny», ellers endring. */
async function GroupForm({ params }: { params: P["params"] }) {
  const { id, gid } = await params;
  const { supabase, trip, isOrganizer } = await getTripContext(id);
  if (!isOrganizer) return <OrganizerOnly />;
  const isNew = gid === "ny";
  const { data: group } = isNew ? { data: null } : await supabase.from("sidequests").select("*").eq("id", gid).eq("trip_id", id).maybeSingle<Sidequest>();
  if (!isNew && !group) notFound();

  return (
    <>
      <PageTitle title={isNew ? "Ny gruppe" : "Endre gruppe"} sub="Oppgaver som deler datoer og har sin egen poengliste" />
      <div className="rounded-2xl bg-fjord-50 p-4">
        <ActionForm action={saveGroup.bind(null, id, group?.id ?? null)} submitLabel={isNew ? "Opprett" : "Lagre"} pendingLabel={isNew ? "Oppretter …" : undefined}>
          <div className="grid grid-cols-[4.5rem_1fr] gap-3">
            <label><span className="label">Ikon</span><input name="emoji" defaultValue={group?.emoji ?? "⭐"} className="input bg-white text-center" /></label>
            <label><span className="label">Navn</span><input name="title" required defaultValue={group?.title} placeholder="F.eks. Kom i form" className="input bg-white" /></label>
          </div>
          <label><span className="label">Beskrivelse (valgfritt)</span><input name="description" defaultValue={group?.description ?? ""} className="input bg-white" /></label>
          <PeriodFields period={group ?? { starts_on: osloToday(), ends_on: null, published: true }} maxDate={trip.ends_on} />
        </ActionForm>
      </div>
      {group && <DeleteSection label="Slett gruppen" warning="Oppgavene i gruppen, med poeng og bilder, slettes også. Vil du beholde en oppgave, flytt den ut først." action={deleteGroup.bind(null, id, group.id)} />}
    </>
  );
}
