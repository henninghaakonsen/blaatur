import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/supabase/server";
import { readPhoto, thumbnail } from "@/lib/photos";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const notFound = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/** Viser et bilde fra en oppgave. RLS avgjør om brukeren ser raden, og filen har ingen adresse utenfor appen. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ photoId: string }> }) {
  const { photoId } = await params;
  if (!UUID.test(photoId)) return notFound();
  const { supabase, user } = await getSessionUser();
  if (!user) return notFound();
  const { data: photo } = await supabase.from("task_photos").select("path").eq("id", photoId).maybeSingle<{ path: string }>();
  const jpeg = photo && await readPhoto(photo.path);
  if (!jpeg) return notFound();
  const body = request.nextUrl.searchParams.has("liten") ? await thumbnail(jpeg) : jpeg;
  return new NextResponse(new Uint8Array(body), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" }, // bare i brukerens egen nettleser
  });
}
