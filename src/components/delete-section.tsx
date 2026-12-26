import { SubmitButton } from "@/components/pending";

/** Sletting som ikke kan angres. Knappen ligger bak ett ekstra trykk, sammen med hva som forsvinner. */
export function DeleteSection({ label, warning, action }: { label: string; warning: string; action: () => Promise<void> }) {
  return (
    <details>
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-red-700">{label}</summary>
      <form action={action} className="mt-2 grid justify-items-start gap-3 rounded-2xl bg-red-50 p-4">
        <p className="text-sm text-red-900">{warning}</p>
        <SubmitButton className="btn bg-red-700 hover:bg-red-800" pendingLabel="Sletter …">Ja, slett</SubmitButton>
      </form>
    </details>
  );
}
