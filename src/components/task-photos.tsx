"use client";
import { startTransition, useOptimistic, useRef, useState } from "react";
import { addTaskPhoto, deleteTaskPhoto } from "@/app/tur/[id]/actions";
import { PendingButton } from "@/components/pending";
import { fitWithin, MAX_PHOTOS_PER_TASK, type TaskPhoto } from "@/lib/photo-rules";
import { fmtDate } from "@/lib/util";

const JPEG_QUALITY = 0.85;
const NETWORK_ERROR = "Fikk ikke lagret. Sjekk nettet og prøv igjen.";
const src = (id: string, small = false) => `/api/bilder/${id}${small ? "?liten" : ""}`;

/** Skalerer ned og gjør om til JPEG før opplasting. Mobilbilder er ofte 5–10 MB, og metadataene blir ikke med. */
async function compress(file: File): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff"; // gjennomsiktige bilder blir ellers svarte i JPEG
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  } catch {
    return null; // filtypen støttes ikke av nettleseren
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Bildene på en oppgave, med opplasting og visning i full størrelse. */
export function TaskPhotos({ taskId, taskTitle, photos, userId, isOrganizer }: {
  taskId: string; taskTitle: string; photos: TaskPhoto[]; userId: string; isOrganizer: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [uploading, setUploading] = useOptimistic(false);
  const [deleting, setDeleting] = useOptimistic(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const open = photos.find((p) => p.id === openId);
  const mine = photos.filter((p) => p.user_id === userId).length;

  function upload(file: File) {
    setError(null);
    startTransition(async () => {
      setUploading(true);
      const jpeg = await compress(file);
      if (!jpeg) return setError("Bildet kunne ikke leses. Prøv et annet.");
      const f = new FormData();
      f.set("photo", jpeg, "bilde.jpg");
      try {
        setError((await addTaskPhoto(taskId, f)).error ?? null);
      } catch {
        setError(NETWORK_ERROR);
      }
    });
  }

  function show(id: string) {
    setDeleteError(null);
    setOpenId(id);
    dialog.current?.showModal();
  }

  function remove(id: string) {
    setDeleteError(null);
    startTransition(async () => {
      setDeleting(true);
      try {
        const result = await deleteTaskPhoto(id);
        if (result.error) setDeleteError(result.error);
        else dialog.current?.close();
      } catch {
        setDeleteError("Fikk ikke slettet. Sjekk nettet og prøv igjen.");
      }
    });
  }

  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => show(p.id)} aria-label={`Vis bildet fra ${p.profiles.display_name}`} className="block overflow-hidden rounded-xl bg-fjord-50">
                {/* Bildene krever innlogging, så next/image kan ikke hente dem. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src(p.id, true)} alt="" loading="lazy" width={64} height={64} className="h-16 w-16 object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {mine < MAX_PHOTOS_PER_TASK && (
        <>
          <input ref={input} type="file" accept="image/*" hidden onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // samme bilde kan velges på nytt etter en feil
            if (file) upload(file);
          }} />
          <PendingButton type="button" pending={uploading} pendingLabel="Laster opp …" onClick={() => input.current?.click()} className="btn-ghost" aria-label={`Legg til bilde på ${taskTitle}`}>
            📷 Legg til bilde
          </PendingButton>
          {!photos.length && <p className="text-xs text-slate-600">Vises for alle på turen</p>}
        </>
      )}
      {error && <p role="alert" className="text-sm font-medium text-red-800">{error}</p>}

      <dialog ref={dialog} onClose={() => setOpenId(null)} aria-label="Bilde" className="m-auto w-[min(42rem,calc(100vw-2rem))] rounded-2xl bg-white p-4 backdrop:bg-fjord-950/80">
        {open && (
          <div className="flex flex-col gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src(open.id)} alt={`${taskTitle}, bilde fra ${open.profiles.display_name}`} className="max-h-[65dvh] w-full rounded-xl object-contain" />
            <p className="text-sm"><b>{open.profiles.display_name}</b> <span className="text-slate-600">· {fmtDate(open.created_at, { day: "numeric", month: "long" })}</span></p>
            {deleteError && <p role="alert" className="text-sm font-medium text-red-800">{deleteError}</p>}
            <div className="flex justify-between gap-2">
              {open.user_id === userId || isOrganizer
                ? <PendingButton type="button" pending={deleting} pendingLabel="Sletter …" onClick={() => remove(open.id)} className="btn-ghost text-red-700">Slett bildet</PendingButton>
                : <span />}
              <button type="button" onClick={() => dialog.current?.close()} className="btn-ghost">Lukk</button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
