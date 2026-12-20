"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createTrip(formData: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_trip", {
    p_name: String(formData.get("name") || "Blåtur"),
    p_starts_on: String(formData.get("starts_on")),
    p_ends_on: String(formData.get("ends_on")),
    p_training_starts_on: (formData.get("training_starts_on") as string) || null,
  });
  if (error) throw new Error(error.message);
  redirect(`/tur/${data}`);
}

export async function joinTrip(formData: FormData) {
  const code = String(formData.get("code") || "").trim();
  redirect(`/bli-med/${encodeURIComponent(code)}`);
}
