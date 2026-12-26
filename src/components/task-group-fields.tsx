"use client";
import { useState } from "react";
import { PeriodFields, type Period } from "@/components/period-fields";

export type GroupOption = { id: string; name: string; summary: string };

/** Valg av gruppe. Uten gruppe får oppgaven egne datoer og egen synlighet. */
export function TaskGroupFields({ groups, initialGroup, period, maxDate }: { groups: GroupOption[]; initialGroup: string; period: Period; maxDate: string }) {
  const [groupId, setGroupId] = useState(initialGroup);
  const group = groups.find((g) => g.id === groupId);
  return (
    <>
      {groups.length > 0 && (
        <label className="block"><span className="label">Gruppe (valgfritt)</span>
          <select name="group" value={groupId} onChange={(e) => setGroupId(e.target.value)} className="input bg-white">
            <option value="">Ingen, oppgaven står alene</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
      )}
      {group
        ? <p className="rounded-xl bg-fjord-100 px-4 py-3 text-sm"><b className="block">Følger {group.name}</b>{group.summary} Poengene teller i gruppens liste og i den samlede.</p>
        : <PeriodFields period={period} maxDate={maxDate} />}
    </>
  );
}
