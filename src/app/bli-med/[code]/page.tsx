import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Spinner } from "@/components/pending";
import { getUser } from "@/lib/supabase/server";
import { friendlyDbError } from "@/lib/db-errors";
import { createLogger } from "@/lib/log";

const log = createLogger("trip");

export default function JoinPage(props: PageProps<"/bli-med/[code]">) {
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <Suspense fallback={<p className="muted flex items-center gap-2"><Spinner /> Melder deg på …</p>}>
        <Join params={props.params} />
      </Suspense>
    </main>
  );
}

async function Join({ params }: { params: PageProps<"/bli-med/[code]">["params"] }) {
  const { code } = await params;
  const { supabase, user } = await getUser(); // melder på, så innloggingen bekreftes hos Supabase
  if (!user) redirect(`/?next=${encodeURIComponent(`/bli-med/${code}`)}`);
  const { data, error } = await supabase.rpc("join_trip", { p_code: decodeURIComponent(code) });
  if (!error && data) {
    log.info({ userId: user.id, tripId: data }, "Bruker ble med på turen");
    redirect(`/tur/${data}`);
  }
  if (error && !/ugyldig kode/.test(error.message)) {
    log.error({ err: error, userId: user.id }, "Kunne ikke bli med på tur");
    return (
      <div className="card">
        <h1 className="h2">Kunne ikke bli med</h1>
        <p className="muted mt-2">{friendlyDbError(error)}</p>
        <Link href="/" className="btn mt-4">Til forsiden</Link>
      </div>
    );
  }
  log.warn({ userId: user.id }, "Ugyldig eller utbyttet deltakerlenke");
  return (
    <div className="card">
      <h1 className="h2">Fant ikke turen</h1>
      <p className="muted mt-2">Koden er ugyldig eller byttet ut. Spør arrangøren om en ny lenke.</p>
      <Link href="/" className="btn mt-4">Til forsiden</Link>
    </div>
  );
}
