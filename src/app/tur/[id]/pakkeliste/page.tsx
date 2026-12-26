import { Suspense } from "react";
import { getTripContext, requireUser } from "@/lib/trip";
import { Empty } from "@/components/ui";
import { addPackingItem, deletePackingItem, togglePackingReveal } from "../actions";

export default function PackingPage(props: PageProps<"/tur/[id]/pakkeliste">) {
  return <Suspense fallback={<div className="card h-40 animate-pulse" />}><Packing params={props.params} /></Suspense>;
}

type Item = { id: string; item: string; category: string | null; revealed: boolean };

async function Packing({ params }: { params: PageProps<"/tur/[id]/pakkeliste">["params"] }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  // RLS sørger for at deltakere bare får avslørte elementer.
  const [{ isOrganizer }, { data }] = await Promise.all([
    getTripContext(id),
    supabase.from("packing_items").select("id, item, category, revealed").eq("trip_id", id)
      .order("category", { nullsFirst: true }).order("created_at").returns<Item[]>(),
  ]);
  const groups = new Map<string, Item[]>();
  for (const it of data ?? []) groups.set(it.category ?? "Annet", [...(groups.get(it.category ?? "Annet") ?? []), it]);

  return (
    <>
      {isOrganizer ? (
        <p className="flex items-start gap-2 rounded-2xl bg-[#fff1c7] px-4 py-3 text-sm text-fjord-950"><span>👁️</span><span>Trykk på merket for å avsløre eller skjule et element for deltakerne.</span></p>
      ) : (
        <p className="rounded-2xl bg-white px-4 py-3 text-sm text-slate-700 shadow-sm ring-1 ring-fjord-100">Dette har arrangørene avslørt så langt. Det kan komme mer! 👀</p>
      )}
      {groups.size === 0 && <div className="card"><Empty icon="🎒">Ingenting her ennå.</Empty></div>}
      {[...groups.entries()].map(([cat, items]) => (
        <section key={cat} className="card">
          <h2 className="h2">{cat}</h2>
          <ul className="mt-2 flex flex-col divide-y divide-fjord-50">
            {items.map((it) => (
              <li key={it.id} className="flex items-center gap-3 py-2.5">
                <span className="h-5 w-5 shrink-0 rounded-md ring-2 ring-fjord-200" aria-hidden />
                <span className="flex-1 font-medium">{it.item}</span>
                {isOrganizer && (
                  <>
                    <form action={togglePackingReveal.bind(null, it.id, !it.revealed)}>
                      <button className={`chip ${it.revealed ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {it.revealed ? "👁️ Synlig" : "🔒 Skjult"}
                      </button>
                    </form>
                    <form action={deletePackingItem.bind(null, it.id)}><button className="btn-icon" aria-label="Slett">✕</button></form>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {isOrganizer && (
        <section className="card">
          <h2 className="h2 mb-3">Legg til</h2>
          <form action={addPackingItem.bind(null, id)} className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <input name="item" required placeholder="F.eks. Badetøy" className="input" />
              <input name="category" placeholder="Kategori (Klær, Utstyr …)" className="input" />
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="revealed" /> Synlig for deltakerne med en gang</label>
            <button className="btn">Legg til</button>
          </form>
        </section>
      )}
    </>
  );
}
