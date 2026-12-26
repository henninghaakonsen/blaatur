"use server";
import { refresh } from "next/cache";
import { getUser } from "@/lib/supabase/server";
import { friendlyDbError, type DbError } from "@/lib/db-errors";
import { MAX_PARTS, parseKr, parseVippsNumber, parseVippsUrl } from "@/lib/payments";
import type { FormState } from "@/components/action-form";
import { createLogger } from "@/lib/log";

const log = createLogger("payment");

// RLS avgjør hvem som får gjøre hva: bare arrangører kan endre noe her.
// Feil returneres som tekst, fordi Next.js skjuler meldingen i kastede feil i produksjon.

const BAD_AMOUNT = "Skriv beløpet i hele kroner, for eksempel 1500.";

const text = (f: FormData, key: string) => String(f.get(key) ?? "").trim();

type Ids = Record<string, string | number>;

/** Klient for innlogget bruker, og «done» som logger utfallet av handlingen. Logg bare id-er, ikke beløp, navn eller Vipps-nummer. */
async function client(action: string, ids: Ids) {
  const { supabase, user } = await getUser();
  if (!user) throw new Error("Ikke innlogget");
  const about = { action, userId: user.id, ...ids };
  const done = (error: DbError | null): FormState => {
    if (error) {
      log.error({ ...about, err: error }, "Handlingen feilet");
      return { error: friendlyDbError(error) };
    }
    log.info(about, "Handling utført");
    refresh();
    return {};
  };
  return { supabase, user, done };
}

// ---- Budsjett ----
export async function saveBudget(tripId: string, f: FormData): Promise<FormState> {
  const amount = parseKr(text(f, "amount"));
  if (!amount) return { error: BAD_AMOUNT };
  const { supabase, done } = await client("saveBudget", { tripId });
  return done((await supabase.from("trip_budgets").upsert({ trip_id: tripId, per_person_kr: amount })).error);
}

// ---- Delbetalinger ----
function readInstallment(f: FormData) {
  const title = text(f, "title");
  const amount = parseKr(text(f, "amount"));
  const dueOn = text(f, "due_on");
  if (!title) return { error: "Gi delbetalingen et navn, for eksempel «Depositum»." };
  if (!amount) return { error: BAD_AMOUNT };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) return { error: "Velg en frist." };
  return { values: { title, amount_kr: amount, due_on: dueOn } };
}

export async function addInstallment(tripId: string, f: FormData): Promise<FormState> {
  const { error, values } = readInstallment(f);
  if (error) return { error };
  const { supabase, done } = await client("addInstallment", { tripId });
  return done((await supabase.from("payment_installments").insert({ trip_id: tripId, ...values })).error);
}

/** Lagrer flere delbetalinger i én spørring, så enten alle eller ingen blir lagret. */
export async function addInstallments(tripId: string, f: FormData): Promise<FormState> {
  const [titles, amounts, dates] = ["title", "amount", "due_on"].map((key) => f.getAll(key).map(String));
  if (titles.length < 1 || titles.length > MAX_PARTS) return { error: `Velg mellom 1 og ${MAX_PARTS} betalinger.` };
  const rows = [];
  for (const [i, title] of titles.entries()) {
    const part = new FormData();
    part.set("title", title);
    part.set("amount", amounts[i] ?? "");
    part.set("due_on", dates[i] ?? "");
    const { error, values } = readInstallment(part);
    if (error) return { error: `${title}: ${error}` };
    rows.push({ trip_id: tripId, ...values });
  }
  const { supabase, done } = await client("addInstallments", { tripId, count: rows.length });
  return done((await supabase.from("payment_installments").insert(rows)).error);
}

export async function updateInstallment(id: string, f: FormData): Promise<FormState> {
  const { error, values } = readInstallment(f);
  if (error) return { error };
  const { supabase, done } = await client("updateInstallment", { installmentId: id });
  return done((await supabase.from("payment_installments").update(values!).eq("id", id)).error);
}

export async function deleteInstallment(id: string): Promise<FormState> {
  const { supabase, done } = await client("deleteInstallment", { installmentId: id });
  return done((await supabase.from("payment_installments").delete().eq("id", id)).error);
}

export async function setPaid(installmentId: string, userId: string, paid: boolean): Promise<FormState> {
  const { supabase, user, done } = await client(paid ? "markPaid" : "unmarkPaid", { installmentId, memberId: userId });
  const table = supabase.from("installment_payments");
  // ignoreDuplicates: to arrangører kan krysse av samtidig uten at den siste får en feil.
  return done((paid
    ? await table.upsert({ installment_id: installmentId, user_id: userId, marked_by: user.id }, { onConflict: "installment_id,user_id", ignoreDuplicates: true })
    : await table.delete().eq("installment_id", installmentId).eq("user_id", userId)).error);
}

// ---- Vipps ----
export async function savePaymentInfo(tripId: string, f: FormData): Promise<FormState> {
  const rawUrl = text(f, "vipps_url");
  const rawNumber = text(f, "vipps_number");
  const url = parseVippsUrl(rawUrl);
  const number = parseVippsNumber(rawNumber);
  if (rawUrl && !url) return { error: "Lenken må komme fra Vipps, for eksempel https://qr.vipps.no/…" };
  if (rawNumber && !number) return { error: "Nummeret må være et mobilnummer eller Vipps-nummer, bare tall." };

  const recipient = text(f, "recipient") || null;
  if (recipient && !url && !number) return { error: "Legg inn en Vipps-lenke eller et nummer også. Vil du fjerne alt, tømmer du alle feltene." };

  const { supabase, done } = await client("savePaymentInfo", { tripId });
  if (!url && !number) return done((await supabase.from("payment_info").delete().eq("trip_id", tripId)).error);
  return done((await supabase.from("payment_info").upsert({
    trip_id: tripId, recipient, vipps_url: url, vipps_number: number,
  })).error);
}
