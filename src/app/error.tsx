"use client";
import { useTransition } from "react";
import Link from "next/link";
import { PendingButton } from "@/components/pending";

/** Vises når noe kaster på serveren. I produksjon har vi bare digest-koden, ikke selve meldingen. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const [retrying, startRetry] = useTransition();
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <div className="card flex flex-col gap-3">
        <h1 className="h2">Noe gikk galt</h1>
        <p className="muted">Det skjedde en feil hos oss, ikke hos deg. Prøv igjen. Skjer det igjen, si fra til arrangøren.</p>
        {digest && <p className="text-xs text-slate-500">Feilkode for arrangøren: {digest} (finnes i Vercel-loggen)</p>}
        <div className="flex gap-2">
          <PendingButton type="button" onClick={() => startRetry(() => retry())} pending={retrying} pendingLabel="Prøver igjen …" className="btn">Prøv igjen</PendingButton>
          <Link href="/" className="btn-ghost">Til forsiden</Link>
        </div>
      </div>
    </main>
  );
}
