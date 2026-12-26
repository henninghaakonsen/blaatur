import { Suspense } from "react";
import { getTripContext, requireUser } from "@/lib/trip";
import { monthlyDates, osloToday, type Installment, type Payment, type PaymentInfo } from "@/lib/payments";
import { PageTitle } from "@/components/ui";
import { MyPayments } from "./my-payments";
import { BudgetSection, InstallmentsSection, VippsSection, type Person } from "./organizer";

export default function PaymentPage(props: PageProps<"/tur/[id]/betaling">) {
  return <Suspense fallback={<div className="skeleton h-40" />}><Payments params={props.params} /></Suspense>;
}

type Member = { user_id: string; profiles: { display_name: string; avatar_url: string | null } };

async function Payments({ params }: { params: PageProps<"/tur/[id]/betaling">["params"] }) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  // RLS sørger for at deltakere bare får sin egen betalingsstatus, og aldri budsjettet.
  const [{ trip, isOrganizer }, installmentsRes, infoRes, paymentsRes, budgetRes, membersRes] = await Promise.all([
    getTripContext(id),
    supabase.from("payment_installments").select("id, title, amount_kr, due_on").eq("trip_id", id).order("due_on").order("created_at").returns<Installment[]>(),
    supabase.from("payment_info").select("recipient, vipps_url, vipps_number").eq("trip_id", id).maybeSingle<PaymentInfo>(),
    supabase.from("installment_payments").select("installment_id, user_id, payment_installments!inner(trip_id)").eq("payment_installments.trip_id", id).returns<Payment[]>(),
    supabase.from("trip_budgets").select("per_person_kr").eq("trip_id", id).maybeSingle<{ per_person_kr: number }>(),
    supabase.from("trip_members").select("user_id, profiles(display_name, avatar_url)").eq("trip_id", id).order("joined_at").returns<Member[]>(),
  ]);
  // Uten dette kunne en feil sett ut som «ikke betalt» eller «ingenting å betale».
  // Mangler bare tabellen (0007 er ikke kjørt ennå), virker resten av siden, og lagring av budsjettet forklarer hva som må gjøres.
  const budgetError = budgetRes.error?.code === "PGRST205" ? null : budgetRes.error;
  const error = [installmentsRes, infoRes, paymentsRes, membersRes].find((r) => r.error)?.error ?? budgetError;
  if (error) throw new Error(`Kunne ikke hente betalinger: ${error.message}`);

  const installments = installmentsRes.data ?? [];
  const payments = paymentsRes.data ?? [];
  const today = osloToday();
  // Forslag til første nye frist: en måned etter den siste som finnes, eller en måned fra i dag.
  const lastDue = installments.at(-1)?.due_on;
  const firstDue = monthlyDates(lastDue && lastDue > today ? lastDue : today, 2, trip.starts_on)[1];
  const paidByMe = new Set(payments.filter((p) => p.user_id === user.id).map((p) => p.installment_id));
  const people: Person[] = (membersRes.data ?? []).map((m) => ({ id: m.user_id, name: m.profiles.display_name, avatar: m.profiles.avatar_url }));

  return (
    <>
      <PageTitle title={isOrganizer ? "Budsjett og betaling" : "Betaling"} />
      <MyPayments installments={installments} paid={paidByMe} info={infoRes.data} today={today} isOrganizer={isOrganizer} />
      {isOrganizer && (
        <>
          <BudgetSection tripId={id} perPerson={budgetRes.data?.per_person_kr ?? null} installments={installments} firstDue={firstDue} tripStart={trip.starts_on} />
          <InstallmentsSection tripId={id} installments={installments} payments={payments} people={people} today={today} />
          <VippsSection tripId={id} info={infoRes.data} />
        </>
      )}
    </>
  );
}
