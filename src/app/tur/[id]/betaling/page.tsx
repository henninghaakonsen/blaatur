import { Suspense } from "react";
import { getTripContext } from "@/lib/trip";
import { osloToday, type BudgetItem, type Installment, type Payment, type PaymentInfo } from "@/lib/payments";
import { MyPayments } from "./my-payments";
import { BudgetSection, InstallmentsSection, VippsSection, type Person } from "./organizer";

export default function PaymentPage(props: PageProps<"/tur/[id]/betaling">) {
  return <Suspense fallback={<div className="card h-40 animate-pulse" />}><Payments params={props.params} /></Suspense>;
}

type Member = { user_id: string; profiles: { display_name: string; avatar_url: string | null } };

async function Payments({ params }: { params: PageProps<"/tur/[id]/betaling">["params"] }) {
  const { id } = await params;
  const { supabase, user, isOrganizer } = await getTripContext(id);
  // RLS sørger for at deltakere bare får sin egen betalingsstatus, og aldri budsjettpostene.
  const [installmentsRes, infoRes, paymentsRes, itemsRes, membersRes] = await Promise.all([
    supabase.from("payment_installments").select("id, title, amount_kr, due_on").eq("trip_id", id).order("due_on").order("created_at").returns<Installment[]>(),
    supabase.from("payment_info").select("recipient, vipps_url, vipps_number").eq("trip_id", id).maybeSingle<PaymentInfo>(),
    supabase.from("installment_payments").select("installment_id, user_id, payment_installments!inner(trip_id)").eq("payment_installments.trip_id", id).returns<Payment[]>(),
    isOrganizer
      ? supabase.from("budget_items").select("id, title, amount_kr, per_person").eq("trip_id", id).order("created_at").returns<BudgetItem[]>()
      : { data: [], error: null },
    isOrganizer
      ? supabase.from("trip_members").select("user_id, profiles(display_name, avatar_url)").eq("trip_id", id).order("joined_at").returns<Member[]>()
      : { data: [], error: null },
  ]);
  // Uten dette kunne en feil sett ut som «ikke betalt» eller «ingenting å betale».
  const error = [installmentsRes, infoRes, paymentsRes, itemsRes, membersRes].find((r) => r.error)?.error;
  if (error) throw new Error(`Kunne ikke hente betalinger: ${error.message}`);

  const installments = installmentsRes.data ?? [];
  const payments = paymentsRes.data ?? [];
  const today = osloToday();
  const paidByMe = new Set(payments.filter((p) => p.user_id === user.id).map((p) => p.installment_id));
  const people: Person[] = (membersRes.data ?? []).map((m) => ({ id: m.user_id, name: m.profiles.display_name, avatar: m.profiles.avatar_url }));

  return (
    <>
      <MyPayments installments={installments} paid={paidByMe} info={infoRes.data} today={today} isOrganizer={isOrganizer} />
      {isOrganizer && (
        <>
          <InstallmentsSection tripId={id} installments={installments} payments={payments} people={people} items={itemsRes.data ?? []} today={today} />
          <BudgetSection tripId={id} items={itemsRes.data ?? []} installments={installments} people={people.length} />
          <VippsSection tripId={id} info={infoRes.data} />
        </>
      )}
    </>
  );
}
