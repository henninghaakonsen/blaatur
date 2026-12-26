import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { browserErrorName, isPushFailure } from "@/lib/push-rules";
import { createLogger } from "@/lib/log";

const log = createLogger("push");

/** Logger hvorfor varsler ikke kunne slås av eller på hos en bruker. Bare kjente årsaker og navn på feil tas med. */
export async function POST(request: NextRequest) {
  const { user } = await getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const body = (await request.json().catch(() => null)) as { reason?: unknown; name?: unknown } | null;
  if (!isPushFailure(body?.reason)) return new NextResponse("Bad request", { status: 400 });
  log.warn({ userId: user.id, reason: body.reason, errorName: browserErrorName(body.name) }, "Varselknappen feilet hos brukeren");
  return new NextResponse(null, { status: 204 });
}
