export type Period = { starts_on: string; ends_on: string | null; published: boolean };

/** Datoer og synlighet, likt for enkeltoppgaver og grupper. */
export function PeriodFields({ period, maxDate }: { period: Period; maxDate: string }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <label className="min-w-0"><span className="label">Fra</span><input type="date" name="starts_on" required defaultValue={period.starts_on} className="input bg-white" /></label>
        <label className="min-w-0"><span className="label">Til (valgfritt)</span><input type="date" name="ends_on" max={maxDate} defaultValue={period.ends_on ?? ""} className="input bg-white" /></label>
      </div>
      <p className="text-xs text-slate-600">Uten sluttdato varer det til dagen før turen. Økter i perioden teller, også de som allerede er registrert.</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={period.published} /> Synlig for deltakerne</label>
    </>
  );
}
