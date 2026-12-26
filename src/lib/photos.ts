import "server-only";
import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/server";
import { createLogger } from "@/lib/log";
import { isJpeg, PHOTO_MAX_SIDE, THUMB_SIDE } from "@/lib/photo-rules";

const log = createLogger("photo");
const BUCKET = "task-photos"; // privat, laget i 0009_bilder.sql
const MAX_INPUT_PIXELS = 25_000_000; // stopper små filer som pakkes ut til enorme bilder
const DELETE_BATCH = 50; // stiene står i adressen når køen tømmes, og den kan ikke være for lang

const files = () => createAdminClient().storage.from(BUCKET);

/**
 * Tegner bildet på nytt som JPEG. Det fjerner all metadata, også posisjon og kameramodell, uansett hva nettleseren sendte.
 * Returnerer null når filen ikke er et lesbart JPEG-bilde (nettleseren konverterer alltid til JPEG først).
 */
export async function cleanJpeg(input: Uint8Array): Promise<Buffer | null> {
  if (!isJpeg(input)) return null;
  try {
    return await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate() // bruk retningen fra metadataene før de forsvinner
      .resize({ width: PHOTO_MAX_SIDE, height: PHOTO_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch (e) {
    log.warn({ err: e, bytes: input.byteLength }, "Bildet kunne ikke leses");
    return null;
  }
}

export const thumbnail = (jpeg: Uint8Array) =>
  sharp(jpeg).resize({ width: THUMB_SIDE, height: THUMB_SIDE, fit: "cover" }).jpeg({ quality: 75 }).toBuffer();

/** Lagrer filen og raden. Kalleren må ha sjekket at brukeren ser oppgaven: her brukes service role. */
export async function storePhoto({ tripId, taskId, userId, jpeg }: { tripId: string; taskId: string; userId: string; jpeg: Buffer }) {
  const path = `${tripId}/${taskId}/${userId}/${crypto.randomUUID()}.jpg`;
  const { error: uploadError } = await files().upload(path, jpeg, { contentType: "image/jpeg" });
  if (uploadError) return { error: uploadError };
  const { error } = await createAdminClient().from("task_photos").insert({ task_id: taskId, user_id: userId, path });
  if (!error) return { error: null };
  const { error: cleanupError } = await files().remove([path]);
  if (cleanupError) log.error({ err: cleanupError, taskId, userId }, "En fil ble liggende igjen uten rad");
  return { error };
}

export async function readPhoto(path: string): Promise<Uint8Array | null> {
  const { data, error } = await files().download(path);
  if (error) {
    log.error({ err: error }, "Bildefilen kunne ikke hentes");
    return null;
  }
  return new Uint8Array(await data.arrayBuffer());
}

/**
 * Sletter filene til bilder som er fjernet fra databasen, uansett om det var bildet, oppgaven, turen eller kontoen som ble
 * slettet. Kaster aldri: går noe galt, ligger stiene igjen, og den daglige jobben prøver på nytt.
 */
export async function removeDeletedPhotos(): Promise<number> {
  let removed = 0;
  try {
    const admin = createAdminClient();
    while (true) {
      const { data, error } = await admin.from("photo_deletions").select("path").order("created_at").limit(DELETE_BATCH).returns<{ path: string }[]>();
      if (error) throw error;
      const paths = data.map((d) => d.path);
      if (!paths.length) break;
      const { error: removeError } = await files().remove(paths);
      if (removeError) throw removeError;
      const { error: queueError } = await admin.from("photo_deletions").delete().in("path", paths);
      if (queueError) throw queueError;
      removed += paths.length;
    }
    if (removed) log.info({ removed }, "Bildefiler slettet");
  } catch (e) {
    log.error({ err: e, removed }, "Kunne ikke slette bildefiler, prøver igjen i den daglige jobben");
  }
  return removed;
}
