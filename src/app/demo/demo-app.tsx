"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar, Empty, Mountains, SectionTitle, SPORT_EMOJI } from "@/components/ui";
import { PoweredByStrava } from "@/components/strava";
import { criteriaMet, criteriaPeriods, describeCriteria, repeatsWeekly, type WorkoutCriteria } from "@/lib/task-rules";
import { duration, fmtDate, km, SPORT_LABELS, sportLabel } from "@/lib/util";
import { initialState, ME, type DemoNotification, type DemoPlanItem, type DemoSidequest, type DemoState, type DemoTask, type DemoWorkout, type Role } from "./data";
import { directionsUrl, embedMapUrl, KINDS, parseCoords, revealLabel, REVEAL_OPTIONS } from "@/lib/plan";
import { osloToUtc } from "@/lib/util";
import Link from "next/link";

const KEY = "blatur-demo-v4";
type Tab = "oversikt" | "program" | "sidequests" | "pakkeliste" | "plan" | "hint" | "gjengen";
const uid = () => Math.random().toString(36).slice(2, 9);

export function DemoApp() {
  // Komponenten lastes bare i nettleseren (se client.tsx), så localStorage er tilgjengelig her.
  const [s, setS] = useState<DemoState | null>(() => {
    try {
      const saved = localStorage.getItem(KEY);
      return saved ? { ...initialState(), ...(JSON.parse(saved) as Partial<DemoState>) } : initialState();
    } catch { return initialState(); }
  });
  const [tab, setTab] = useState<Tab>("oversikt");
  const [openSq, setOpenSq] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [editPlan, setEditPlan] = useState<string | null>(null);
  const [bell, setBell] = useState(false);
  const [tripEdit, setTripEdit] = useState(false);

  useEffect(() => { if (s) localStorage.setItem(KEY, JSON.stringify(s)); }, [s]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);

  if (!s) return <div className="grid min-h-screen place-items-center text-slate-600">Laster demo …</div>;

  const role = s.role;
  const me = ME[role];
  const isOrg = role === "organizer";
  const seen = new Set(s.seen[me] ?? []);
  const unread = feedOf(s, me).filter((n) => n.by !== me && !seen.has(n.id)).length;
  // Når en endring varsler gjengen, får den som gjorde det en bekreftelse som toast.
  const update = (fn: (d: DemoState) => DemoState) => {
    const next = fn(s);
    setS(next);
    const n = next.notifications[0];
    if (n && n.id !== s.notifications[0]?.id) setToast(`🔔 Varslet gjengen: ${n.text}`);
  };
  const go = (t: Tab) => { setTab(t); setOpenSq(null); window.scrollTo({ top: 0 }); };
  const switchRole = (r: Role) => { update((d) => ({ ...d, role: r })); if (r === "participant" && (tab === "plan" || tab === "hint")) go("oversikt"); if (r === "organizer" && tab === "program") go("plan"); };

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: "oversikt", label: "Oversikt", icon: "🏠" },
    ...(!isOrg ? [{ id: "program" as Tab, label: "Program", icon: "📍" }] : []),
    { id: "sidequests", label: "Sidequests", icon: "🚩" },
    { id: "pakkeliste", label: "Pakkeliste", icon: "🎒" },
    ...(isOrg ? [{ id: "plan" as Tab, label: "Plan", icon: "🗺️" }, { id: "hint" as Tab, label: "Hint", icon: "💡" }] : []),
    { id: "gjengen", label: "Gjengen", icon: "👥" },
  ];

  return (
    <div className="min-h-full pb-28">
      <aside aria-label="Demo-verktøy" className="sticky top-0 z-30 flex items-center justify-between gap-2 bg-sun-400 px-3 py-1.5 text-sm font-semibold text-fjord-950">
        <span>🧪 Demo</span>
        <label className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden>⏱️</span><span className="sr-only">Tidsmaskin: se appen som om det var</span>
          <select value={s.clock ?? ""} onChange={(e) => update((d) => ({ ...d, clock: e.target.value || null }))}
            className="min-h-11 min-w-0 rounded-full bg-white/70 px-3 font-semibold">
            <option value="">I dag</option>
            {CLOCKS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        <button onClick={() => { localStorage.removeItem(KEY); setS(initialState()); go("oversikt"); }} className="min-h-11 rounded-full bg-white/70 px-3">Nullstill</button>
      </aside>

      <header className="relative overflow-hidden bg-gradient-to-b from-fjord-950 via-fjord-900 to-fjord-700 pb-12 pt-5 text-white">
        <Mountains className="absolute inset-x-0 bottom-0 h-20 w-full text-fjord-950" />
        <div className="absolute right-6 top-24 h-12 w-12 rounded-full bg-sun-400 opacity-90" aria-hidden />
        <div className="relative mx-auto max-w-2xl px-4">
          <div className="flex items-center justify-between">
            <button onClick={() => { setBell(true); update((d) => ({ ...d, seen: { ...d.seen, [me]: feedOf(d, me).map((n) => n.id) } })); }}
              className="relative grid h-11 w-11 place-items-center rounded-full bg-white/10 text-lg backdrop-blur" aria-label={unread ? `Varsler, ${unread} nye` : "Varsler"}>
              🔔{unread > 0 && <span aria-hidden className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-sun-400 px-1 text-[11px] font-bold text-fjord-950">{unread}</span>}
            </button>
            <div role="group" aria-label="Se appen som" className="flex rounded-full bg-white/10 p-1 text-sm font-semibold backdrop-blur">
              {(["participant", "organizer"] as Role[]).map((r) => (
                <button key={r} onClick={() => switchRole(r)} aria-pressed={role === r}
                  className={`min-h-11 rounded-full px-3.5 transition ${role === r ? (r === "organizer" ? "bg-sun-400 text-fjord-950" : "bg-white text-fjord-900") : "text-fjord-100"}`}>
                  {r === "organizer" ? "🔑 Arrangør" : "Deltaker"}
                </button>
              ))}
            </div>
          </div>
          <h1 className="mt-5 font-display text-4xl font-bold tracking-tight">{s.trip.name}{isOrg && <button onClick={() => setTripEdit(true)} className="ml-1 inline-grid h-11 w-11 place-items-center rounded-full align-middle text-base" aria-label="Rediger turen og destinasjonen">✏️</button>}</h1>
          <p className="mt-1 text-fjord-200">{fmtDate(s.trip.starts_on, { day: "numeric", month: "long" })} – {fmtDate(s.trip.ends_on)}</p>
        </div>
      </header>

      <main className="relative mx-auto -mt-6 flex max-w-2xl flex-col gap-4 px-4">
        {tab === "oversikt" && <Overview s={s} update={update} setToast={setToast} isOrg={isOrg} me={me} openSq={(id) => { setTab("sidequests"); setOpenSq(id); }} goHint={() => go("hint")} openPlace={setPlace} />}
        {tab === "program" && !isOrg && <Program s={s} openPlace={setPlace} />}
        {tab === "sidequests" && !openSq && <SidequestList s={s} isOrg={isOrg} me={me} open={setOpenSq} update={update} />}
        {tab === "sidequests" && openSq && (
          <SidequestPage s={s} sq={s.sidequests.find((x) => x.id === openSq)!} isOrg={isOrg} me={me} update={update} back={() => setOpenSq(null)} setToast={setToast} />
        )}
        {tab === "pakkeliste" && <Packing s={s} isOrg={isOrg} update={update} />}
        {tab === "plan" && isOrg && <Plan s={s} update={update} openPlace={setPlace} edit={setEditPlan} />}
        {tab === "hint" && isOrg && <Hints s={s} update={update} setToast={setToast} />}
        {tab === "gjengen" && <Crew s={s} me={me} isOrg={isOrg} update={update} />}
      </main>

      {place && s.plan.find((p) => p.id === place) && (
        <PlaceSheet item={s.plan.find((p) => p.id === place)!} isOrg={isOrg} now={nowOf(s)} close={() => setPlace(null)}
          edit={() => { setEditPlan(place); setPlace(null); }}
          remove={() => { if (confirm("Slette punktet fra planen?")) { update((d) => ({ ...d, plan: d.plan.filter((x) => x.id !== place) })); setPlace(null); } }} />
      )}
      {editPlan && s.plan.find((p) => p.id === editPlan) && (
        <Sheet title="Rediger planpunkt" close={() => setEditPlan(null)}>
          <PlanForm s={s} initial={s.plan.find((p) => p.id === editPlan)!} submitLabel="Lagre"
            save={(item) => { update((d) => ({ ...d, plan: d.plan.map((x) => x.id === item.id ? item : x) })); setEditPlan(null); setToast("✓ Planpunktet er oppdatert"); }}
            remove={() => { if (confirm("Slette punktet fra planen?")) { update((d) => ({ ...d, plan: d.plan.filter((x) => x.id !== editPlan) })); setEditPlan(null); } }} />
        </Sheet>
      )}
      {bell && <Sheet title="Varsler" close={() => setBell(false)}><Feed s={s} me={me} /></Sheet>}
      {tripEdit && isOrg && <Sheet title="Turen" close={() => setTripEdit(false)}><TripForm s={s} update={update} done={() => { setTripEdit(false); setToast("✓ Turen er oppdatert"); }} /></Sheet>}

      {toast && (
        <div role="status" aria-live="polite" className="fixed inset-x-4 top-14 z-50 mx-auto max-w-md rounded-2xl bg-fjord-950 px-4 py-3 text-sm font-medium text-white shadow-xl">{toast}</div>
      )}

      <nav aria-label="Hovedmeny" className="fixed inset-x-0 bottom-0 z-20 border-t border-fjord-100 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg">
        <ul className="mx-auto flex max-w-2xl">
          {tabs.map((t) => (
            <li key={t.id} className="flex-1">
              <button onClick={() => go(t.id)} aria-current={tab === t.id ? "page" : undefined} className={`flex min-h-14 w-full flex-col items-center gap-0.5 px-0.5 pb-2 pt-2 text-[11px] font-semibold leading-tight ${tab === t.id ? "text-fjord-700" : "text-slate-600"}`}>
                <span aria-hidden className={`grid h-7 w-11 place-items-center rounded-full text-base ${tab === t.id ? "bg-fjord-100" : "grayscale"}`}>{t.icon}</span>
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

// ---------- logikk ----------
const CLOCKS = [
  { value: "2027-09-15T08:00:00.000Z", label: "Dagen før turen" },
  { value: "2027-09-15T18:05:00.000Z", label: "Avsløringen 20:05" },
  { value: "2027-09-16T04:45:00.000Z", label: "Avreise 06:45" },
  { value: "2027-09-16T15:30:00.000Z", label: "Dag 1, 17:30" },
  { value: "2027-09-17T05:30:00.000Z", label: "Dag 2, 07:30" },
  { value: "2027-09-18T06:30:00.000Z", label: "Dag 3, 08:30" },
];
const nowOf = (s: DemoState) => (s.clock ? new Date(s.clock) : new Date());
const startOf = (p: DemoPlanItem) => osloToUtc(`${p.day}T${p.time}`);
const isRevealed = (p: DemoPlanItem, now: Date) =>
  p.reveal === "immediately" || (p.reveal === "before" && now.getTime() >= startOf(p).getTime() - p.revealMin * 60_000);
const daysTo = (date: string, now: Date) => {
  const a = new Date(`${date}T00:00:00`); const b = new Date(now); b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
};
function relTime(target: Date, now: Date) {
  const min = Math.round((target.getTime() - now.getTime()) / 60_000);
  if (min < -5) return "pågår nå";
  if (min <= 5) return "nå";
  if (min < 60) return `om ${min} min`;
  if (min < 24 * 60) return `om ${Math.floor(min / 60)} t ${min % 60 ? `${min % 60} min` : ""}`.trim();
  return `om ${Math.round(min / 1440)} dager`;
}
/** Neste (eller pågående) punkt som brukeren får se. */
function nextItem(s: DemoState, isOrg: boolean, now: Date) {
  return [...s.plan]
    .filter((p) => (isOrg || isRevealed(p, now)) && startOf(p).getTime() >= now.getTime() - 60 * 60_000)
    .sort((a, b) => startOf(a).getTime() - startOf(b).getTime())[0];
}
// --- gjentakende oppgaver: «X ganger per uke/måned» ---
const periodKey = (iso: string, per: "week" | "month") => {
  const d = new Date(iso);
  if (per === "month") return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** Alle periodene fra sidequesten startet til i dag (eller slutt). */
function periodsSoFar(sq: DemoSidequest, per: "week" | "month", now: Date) {
  const end = Math.min(now.getTime(), new Date(`${sq.ends_on}T23:59:59`).getTime());
  const keys = new Set<string>();
  for (let t = new Date(`${sq.starts_on}T12:00:00`).getTime(); t <= end; t += 86_400_000) keys.add(periodKey(new Date(t).toISOString(), per));
  return [...keys];
}
const matches = (c: WorkoutCriteria, w: DemoWorkout) =>
  (!c.sports?.length || c.sports.includes(w.sport_type)) && w.distance_m >= (c.min_km ?? 0) * 1000 && w.moving_time_s >= (c.min_minutes ?? 0) * 60;
function recurringProgress(s: DemoState, t: DemoTask, userId: string, sq: DemoSidequest) {
  const r = t.recurring!;
  const now = new Date();
  const from = new Date(`${sq.starts_on}T00:00:00`).getTime(), to = new Date(`${sq.ends_on}T23:59:59`).getTime();
  const times = (r.source === "workout"
    ? s.workouts.filter((w) => w.userId === userId && matches(t.criteria, w)).map((w) => w.started_at)
    : s.logs.filter((l) => l.taskId === t.id && l.userId === userId).map((l) => l.at))
    .filter((at) => { const x = new Date(at).getTime(); return x >= from && x <= to; });
  const count = new Map<string, number>();
  for (const at of times) { const k = periodKey(at, r.per); count.set(k, (count.get(k) ?? 0) + 1); }
  const periods = periodsSoFar(sq, r.per, now);
  const current = count.get(periodKey(now.toISOString(), r.per)) ?? 0;
  const fulfilled = periods.filter((k) => (count.get(k) ?? 0) >= r.times).length;
  return { current, fulfilled, periods: periods.length, times: r.times };
}
const thisPer = (per: "week" | "month") => (per === "week" ? "denne uka" : "denne måneden");
const perLabel = (per: "week" | "month") => (per === "week" ? "uke" : "måned");
const perPlural = (per: "week" | "month", n: number) => (per === "week" ? (n === 1 ? "uke" : "uker") : (n === 1 ? "måned" : "måneder"));
function describeTask(t: DemoTask) {
  if (t.rule === "recurring" && t.recurring) {
    const what = t.recurring.source === "workout" ? `økter${t.criteria.sports?.length || t.criteria.min_km || t.criteria.min_minutes ? ` (${describeCriteria({ ...t.criteria, count: 1 }).replace(/^én økt ?/, "")})` : ""} fra Strava teller automatisk` : "kryss av hver gang";
    return `🔁 ${t.recurring.times} ganger per ${perLabel(t.recurring.per)} · ${what} · ${t.points}p per ${perLabel(t.recurring.per)}`;
  }
  return t.rule === "workout" ? `⚡ Løses automatisk: ${describeCriteria(t.criteria)}` : "Kryss av selv når du har gjort det";
}
/** Trening er en oppgavetype: treningsdelen vises når minst én oppgave løses av økter. */
function usesWorkouts(tasks: DemoTask[]) {
  return tasks.some((t) => t.rule === "workout" || (t.rule === "recurring" && t.recurring?.source === "workout"));
}

function taskDone(s: DemoState, t: DemoTask, userId: string, sq: DemoSidequest) {
  if (t.rule === "manual") return s.manualDone.some((d) => d.taskId === t.id && d.userId === userId);
  if (t.rule === "recurring" && t.recurring) { const r = recurringProgress(s, t, userId, sq); return r.current >= r.times; }
  return criteriaMet(t.criteria, s.workouts.filter((w) => w.userId === userId), sq.starts_on, sq.ends_on);
}
/** Poeng for én oppgave. Gjentakende oppgaver gir poeng for hver fullførte periode. */
function taskPoints(s: DemoState, t: DemoTask, userId: string, sq: DemoSidequest) {
  if (t.rule === "recurring" && t.recurring) return recurringProgress(s, t, userId, sq).fulfilled * t.points;
  if (t.rule === "workout" && repeatsWeekly(t.criteria)) return criteriaPeriods(t.criteria, s.workouts.filter((w) => w.userId === userId), sq.starts_on, sq.ends_on) * t.points;
  return taskDone(s, t, userId, sq) ? t.points : 0;
}
function taskMax(t: DemoTask, sq: DemoSidequest) {
  return t.rule === "recurring" && t.recurring ? periodsSoFar(sq, t.recurring.per, new Date()).length * t.points : t.points;
}
function pointsBoard(s: DemoState, sq: DemoSidequest) {
  const tasks = s.tasks.filter((t) => t.sidequestId === sq.id);
  return s.people.map((p) => ({
    p, points: tasks.reduce((a, t) => a + taskPoints(s, t, p.id, sq), 0), done: tasks.filter((t) => taskPoints(s, t, p.id, sq) > 0).length,
  })).sort((a, b) => b.points - a.points || b.done - a.done);
}

// --- varsler ---
/** Legger et varsel til gjengen i lista. I den ekte appen blir dette et push-varsel. */
function notify(d: DemoState, icon: string, text: string): DemoState {
  return { ...d, notifications: [{ id: uid(), at: new Date().toISOString(), icon, text, by: ME[d.role] }, ...d.notifications] };
}
const first = (s: DemoState, id: string) => nameOf(s, id).split(" ")[0];
/** Varsler brukeren ser: lagrede hendelser + hint, programpunkter og avsløringen når tiden er inne. */
function feedOf(s: DemoState, me: string): DemoNotification[] {
  const now = nowOf(s);
  const isOrg = s.people.find((p) => p.id === me)?.role === "organizer";
  const derived: DemoNotification[] = [
    ...s.hints.filter((h) => new Date(h.publish_at) <= now).map((h) => ({ id: `hint-${h.id}`, at: h.publish_at, icon: "💡", text: `Nytt hint: ${h.body}`, by: "kari" })),
    ...s.plan.filter((p) => p.reveal === "before" && isRevealed(p, now)).map((p) => ({
      id: `plan-${p.id}`, at: new Date(startOf(p).getTime() - p.revealMin * 60_000).toISOString(), icon: "📍", text: `Nytt i programmet: ${p.title} kl. ${p.time}${p.location ? `, ${p.location}` : ""}`, by: "kari",
    })),
    ...(now >= new Date(s.destination.revealAt) ? [{ id: "reveal", at: s.destination.revealAt, icon: "🎉", text: `Destinasjonen er avslørt: ${s.destination.name}!`, by: "kari" }] : []),
  ];
  return [...s.notifications, ...(isOrg ? derived.filter((n) => n.id.startsWith("hint") || n.id === "reveal") : derived)]
    .filter((n) => new Date(n.at) <= new Date(Math.max(now.getTime(), Date.now())))
    .sort((a, b) => b.at.localeCompare(a.at));
}
function kmBoard(s: DemoState, sq: DemoSidequest, from?: string) {
  const f = new Date(`${from ?? sq.starts_on}T00:00:00`).getTime();
  return s.people.map((p) => {
    const ws = s.workouts.filter((w) => w.userId === p.id && new Date(w.started_at).getTime() >= f);
    return { p, m: ws.reduce((a, w) => a + w.distance_m, 0), sec: ws.reduce((a, w) => a + w.moving_time_s, 0), n: ws.length };
  }).sort((a, b) => b.m - a.m);
}
const monday = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const nameOf = (s: DemoState, id: string) => s.people.find((p) => p.id === id)?.name ?? "?";

// ---------- sider ----------
function Overview({ s, update, setToast, isOrg, me, openSq, goHint, openPlace }: { s: DemoState; update: (f: (d: DemoState) => DemoState) => void; setToast: (t: string) => void; isOrg: boolean; me: string; openSq: (id: string) => void; goHint: () => void; openPlace: (id: string) => void }) {
  const nowD = nowOf(s);
  const d = daysTo(s.trip.starts_on, nowD);
  const now = nowD.toISOString();
  const next = d <= 1 ? nextItem(s, isOrg, nowD) : undefined;
  const onTrip = d <= 0 && daysTo(s.trip.ends_on, nowD) >= 0;
  const revealed = nowD.getTime() >= new Date(s.destination.revealAt).getTime();
  const hints = s.hints.filter((h) => h.publish_at <= now).sort((a, b) => b.publish_at.localeCompare(a.publish_at));
  const scheduled = s.hints.filter((h) => h.publish_at > now).length;
  const sqs = s.sidequests.filter((x) => isOrg || x.published);
  return (
    <>
      <section className="card overflow-hidden p-0">
        <div className="flex items-stretch">
          <div className="flex-1 p-5">
            {onTrip ? (
              <><p className="eyebrow text-fjord-700">Dag {1 - d} av turen</p><p className="mt-1 font-display text-4xl font-bold">Turen er i gang! 🎉</p></>
            ) : (
              <><p className="eyebrow text-fjord-700">Avreise om</p>
              <p className="mt-1 font-display text-6xl font-bold leading-none tracking-tight">{d}<span className="ml-2 text-2xl font-semibold text-slate-600">{d === 1 ? "dag" : "dager"}</span></p></>
            )}
            <p className="muted mt-2">{isOrg ? `Planen har ${s.plan.length} punkter. ${scheduled} hint ligger klare.` : revealed ? `Vi skal til ${s.destination.name}!` : "Hvor dere skal? Det får du ikke vite ennå."}</p>
          </div>
          {!isOrg && !revealed && (
            <a href="#gjett" className="grid w-28 place-items-center bg-gradient-to-b from-sun-300 to-sun-400 p-3 text-center">
              <div><p className="text-3xl">🤔</p><p className="mt-1 text-xs font-semibold leading-tight text-fjord-950">Hvor? Gjett under!</p></div>
            </a>
          )}
        </div>
      </section>

      {revealed && <RevealCard s={s} />}
      {next && <NextCard item={next} now={nowD} open={() => openPlace(next.id)} />}
      {!revealed && !isOrg && <GuessCard s={s} me={me} update={update} setToast={setToast} now={nowD} />}
      {isOrg && <DestinationAdmin s={s} update={update} setToast={setToast} now={nowD} />}

      <section className="card">
        <SectionTitle title="Hint" sub={isOrg ? undefined : "Arrangørene slipper litt etter litt"} action={isOrg && <button onClick={goHint} className="btn-ghost">Administrer</button>} />
        <ul className="flex flex-col gap-3">
          {hints.map((h, i) => (
            <li key={h.id} className={`relative rounded-2xl p-4 pl-12 ${i === 0 ? "bg-gradient-to-br from-sun-300/60 to-sun-300/20" : "bg-fjord-50"}`}>
              <span className="absolute left-4 top-4 text-xl">{i === 0 ? "✨" : "🔍"}</span>
              <p className="whitespace-pre-wrap font-medium">{h.body}</p>
              <p className="muted mt-1 text-xs">{fmtDate(h.publish_at, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
            </li>
          ))}
          {!hints.length && <Empty icon="🔍">Ingen hint ennå.</Empty>}
        </ul>
      </section>

      <div>
        <p className="eyebrow mb-2 px-1 text-fjord-700">Sidequests</p>
        <div className="flex flex-col gap-3">
          {sqs.map((sq) => {
            const tasks = s.tasks.filter((t) => t.sidequestId === sq.id);
            const done = tasks.filter((t) => taskDone(s, t, me, sq));
            const pts = tasks.reduce((a, t) => a + taskPoints(s, t, me, sq), 0);
            const max = tasks.reduce((a, t) => a + taskMax(t, sq), 0);
            return (
              <button key={sq.id} onClick={() => openSq(sq.id)} className="card card-link flex items-center gap-4 text-left">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-fjord-50 text-2xl">{sq.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-bold">{sq.title}{!sq.published && <span className="chip ml-2 bg-slate-100 text-slate-600">Skjult</span>}</p>
                  <p className="muted">{done.length} av {tasks.length} oppgaver · {pts} av {max} poeng</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fjord-50"><div className="h-full rounded-full bg-gradient-to-r from-fjord-400 to-fjord-600" style={{ width: `${max ? (pts / max) * 100 : 0}%` }} /></div>
                </div>
                <span className="text-xl text-slate-300">›</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

function SidequestList({ s, isOrg, me, open, update }: { s: DemoState; isOrg: boolean; me: string; open: (id: string) => void; update: (f: (d: DemoState) => DemoState) => void }) {
  const [form, setForm] = useState(false);
  return (
    <>
      <p className="rounded-2xl bg-white px-4 py-3 text-sm text-slate-700 shadow-sm ring-1 ring-fjord-100">Sidequests er utfordringer fram mot turen, med oppgaver som gir poeng. Noen krysser man av selv, andre løses automatisk av treningsøkter.</p>
      {s.sidequests.filter((x) => isOrg || x.published).map((sq) => {
        const tasks = s.tasks.filter((t) => t.sidequestId === sq.id);
        const done = tasks.filter((t) => taskDone(s, t, me, sq)).length;
        const leader = pointsBoard(s, sq)[0];
        return (
          <button key={sq.id} onClick={() => open(sq.id)} className="card card-link text-left">
            <div className="flex items-center gap-4">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-fjord-500 to-fjord-800 text-3xl">{sq.emoji}</span>
              <div className="flex-1">
                <p className="font-display text-xl font-bold">{sq.title}</p>
                <p className="muted">{sq.description}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="chip bg-fjord-50 text-fjord-700">✓ {done}/{tasks.length} oppgaver</span>
              {leader && leader.points > 0 && <span className="chip bg-sun-300/50 text-fjord-950">👑 {leader.p.name.split(" ")[0]} leder</span>}
              {usesWorkouts(tasks) && <span className="chip bg-[#FC5200]/10 text-[#c23d00]">⚡ Økter teller</span>}
              {!sq.published && <span className="chip bg-slate-100 text-slate-600">Skjult for deltakere</span>}
            </div>
          </button>
        );
      })}
      {isOrg && (form ? (
        <div className="card">
          <h2 className="h2 mb-3">Ny sidequest</h2>
          <SidequestForm submitLabel="Opprett" cancel={() => setForm(false)} save={(sq) => {
            update((d) => { const n = { ...d, sidequests: [...d.sidequests, sq] }; return sq.published ? notify(n, sq.emoji, `Ny sidequest: ${sq.title}`) : n; });
            setForm(false); open(sq.id);
          }} />
        </div>
      ) : (
        <button onClick={() => setForm(true)} className="card card-link flex items-center gap-3 text-left">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-sun-300/60 text-xl">+</span>
          <span className="h2">Ny sidequest</span>
        </button>
      ))}
    </>
  );
}

const SIM: { label: string; sport: string; km: number; min: number }[] = [
  { label: "🏃 Løpetur 10,5 km", sport: "Run", km: 10.5, min: 58 },
  { label: "🚴 Sykkeltur 35 km", sport: "Ride", km: 35, min: 80 },
  { label: "🥾 Fjelltur 3,5 t", sport: "Hike", km: 12, min: 210 },
  { label: "🏋️ Styrke 45 min", sport: "WeightTraining", km: 0, min: 45 },
];

function SidequestPage({ s, sq, isOrg, me, update, back, setToast }: {
  s: DemoState; sq: DemoSidequest; isOrg: boolean; me: string; update: (f: (d: DemoState) => DemoState) => void; back: () => void; setToast: (t: string) => void;
}) {
  const tasks = s.tasks.filter((t) => t.sidequestId === sq.id);
  const board = pointsBoard(s, sq);
  const [kmPeriod, setKmPeriod] = useState<"total" | "week">("total");
  const [metric, setMetric] = useState<"km" | "min">("km");
  const [editing, setEditing] = useState(false);
  const [editTask, setEditTask] = useState<string | null>(null);
  const [awardFor, setAwardFor] = useState<string | null>(null);
  const kb = useMemo(() => {
    const rows = kmBoard(s, sq, kmPeriod === "week" ? monday() : undefined);
    return metric === "km" ? rows : [...rows].sort((a, b) => b.sec - a.sec);
  }, [s, sq, kmPeriod, metric]);
  const val = (r: { m: number; sec: number }) => (metric === "km" ? r.m : r.sec);
  const kmMax = Math.max(1, ...kb.map(val));
  const kbTotal = kb.reduce((a, r) => a + val(r), 0);
  const feed = s.workouts.filter((w) => w.started_at >= sq.starts_on).slice(0, 8);

  function simulate(x: (typeof SIM)[number]) {
    const before = tasks.filter((t) => taskDone(s, t, me, sq)).map((t) => t.id);
    const w = { id: uid(), userId: me, sport_type: x.sport, name: x.label.slice(3), distance_m: x.km * 1000, moving_time_s: x.min * 60, started_at: new Date().toISOString(), source: "strava" as const };
    const next = { ...s, workouts: [w, ...s.workouts] };
    const solved = tasks.filter((t) => !before.includes(t.id) && taskDone(next, t, me, sq));
    update(() => solved.length ? notify(next, "⚡", `${first(s, me)} løste ${solved.map((t) => `«${t.title}»`).join(", ")} med en økt fra Strava`) : next);
    setToast(solved.length ? `🎉 Økt fra Strava! Løste automatisk: ${solved.map((t) => `«${t.title}»`).join(", ")}` : "Økt fra Strava registrert. Ingen nye oppgaver løst denne gangen.");
  }

  return (
    <>
      <button onClick={back} className="min-h-11 self-start rounded-full bg-white px-4 text-sm font-semibold text-fjord-700 shadow-sm ring-1 ring-fjord-100">‹ Alle sidequests</button>
      <section className="card">
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-fjord-500 to-fjord-800 text-3xl">{sq.emoji}</span>
          <div className="flex-1">
            <h2 className="font-display text-2xl font-bold">{sq.title}</h2>
            <p className="muted">{sq.description}</p>
          </div>
        </div>
        {isOrg && (
          <div className="mt-3 flex items-center justify-between gap-2">
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" checked={sq.published} onChange={(e) => { const on = e.target.checked; update((d) => { const n = { ...d, sidequests: d.sidequests.map((x) => x.id === sq.id ? { ...x, published: on } : x) }; return on ? notify(n, sq.emoji, `Ny sidequest: ${sq.title}`) : n; }); }} />
              Synlig for deltakerne
            </label>
            <button onClick={() => setEditing(true)} className="btn-ghost">✏️ Rediger</button>
          </div>
        )}
      </section>
      {editing && (
        <Sheet title="Rediger sidequest" close={() => setEditing(false)}>
          <SidequestForm initial={sq} submitLabel="Lagre" cancel={() => setEditing(false)}
            save={(x) => { update((d) => ({ ...d, sidequests: d.sidequests.map((y) => y.id === x.id ? x : y) })); setEditing(false); setToast("✓ Sidequesten er oppdatert"); }}
            remove={() => {
              if (!confirm(`Slette «${sq.title}» med alle oppgavene?`)) return;
              const ids = new Set(s.tasks.filter((t) => t.sidequestId === sq.id).map((t) => t.id));
              update((d) => ({ ...d, sidequests: d.sidequests.filter((y) => y.id !== sq.id), tasks: d.tasks.filter((t) => !ids.has(t.id)),
                manualDone: d.manualDone.filter((x) => !ids.has(x.taskId)), logs: d.logs.filter((x) => !ids.has(x.taskId)), awards: d.awards.filter((x) => !ids.has(x.taskId)) }));
              back();
            }} />
        </Sheet>
      )}

      <section className="card">
        <SectionTitle title="Oppgaver" sub={usesWorkouts(tasks) ? "⚡-oppgaver løses automatisk når økta kommer fra Strava" : undefined} />
        <ul className="flex flex-col gap-2">
          {tasks.map((t) => {
            const done = taskDone(s, t, me, sq);
            const others = s.people.filter((p) => p.id !== me && taskPoints(s, t, p.id, sq) > 0);
            const rec = t.rule === "recurring" && t.recurring ? recurringProgress(s, t, me, sq) : null;
            const winners = s.awards.filter((a) => a.taskId === t.id);
            const toggleManual = () => update((d) => done
              ? { ...d, manualDone: d.manualDone.filter((x) => !(x.taskId === t.id && x.userId === me)) }
              : notify({ ...d, manualDone: [...d.manualDone, { taskId: t.id, userId: me }] }, "✅", `${first(d, me)} klarte «${t.title}»`));
            const logOnce = () => update((d) => {
              const n = { ...d, logs: [...d.logs, { id: uid(), taskId: t.id, userId: me, at: new Date().toISOString() }] };
              const r = recurringProgress(n, t, me, sq);
              return r.current === r.times ? notify(n, "🔁", `${first(d, me)} klarte «${t.title}» ${thisPer(t.recurring!.per)}`) : n;
            });
            return (
              <li key={t.id} className={`flex items-start gap-3 rounded-2xl p-3 ${done ? "bg-emerald-50" : "bg-fjord-50"}`}>
                {t.rule === "manual" ? (
                  <button aria-label={done ? "Angre" : "Kryss av"} onClick={toggleManual}
                    className={`hit mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-bold ${done ? "bg-emerald-500 text-white" : "bg-white ring-2 ring-fjord-200"}`}>{done ? "✓" : ""}</button>
                ) : (
                  <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-sm ${done ? "bg-emerald-500 text-white" : "bg-white ring-2 ring-dashed ring-[#FC5200]/40"}`}>{done ? "✓" : t.rule === "recurring" ? "🔁" : "⚡"}</span>
                )}
                <div className="min-w-0 flex-1">
                  <p className={`font-semibold ${done ? "text-emerald-900" : ""}`}>{t.title}</p>
                  <p className="text-xs text-slate-600">{describeTask(t)}</p>
                  {rec && (
                    <div className="mt-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-fjord-700">
                        <span>{thisPer(t.recurring!.per).replace("d", "D")}: {Math.min(rec.current, rec.times)} av {rec.times}</span>
                        <span className="text-slate-600">Klart {rec.fulfilled} av {rec.periods} {perPlural(t.recurring!.per, rec.periods)}</span>
                      </div>
                      <div className="mt-1 flex gap-1">{Array.from({ length: rec.times }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < rec.current ? "bg-emerald-500" : "bg-white"}`} />)}</div>
                      {t.recurring!.source === "manual" && <button onClick={logOnce} className="btn-ghost mt-2 bg-white py-1.5">+ Gjort en gang til</button>}
                    </div>
                  )}
                  {(t.prize || t.prizeShots) && (
                    <p className="mt-1.5 text-xs font-semibold text-fjord-950">🏆 Premie: {[t.prize, t.prizeShots ? `${t.prizeShots} straffeshots å dele ut` : ""].filter(Boolean).join(" + ")}
                      {winners.length > 0 && <span className="font-normal text-slate-600"> · vunnet av {winners.map((w) => first(s, w.userId)).join(", ")}</span>}</p>
                  )}
                  {others.length > 0 && (
                    <div className="mt-1.5 flex items-center gap-1">
                      <div className="flex -space-x-2">{others.slice(0, 5).map((p) => <Avatar key={p.id} name={p.name} size={22} />)}</div>
                      <span className="text-xs text-slate-600">{others.length === 1 ? `${others[0].name.split(" ")[0]} har klart den` : `${others.length} andre har klart den`}</span>
                    </div>
                  )}
                  {isOrg && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button onClick={() => setEditTask(t.id)} className="btn-ghost bg-white py-1">✏️ Rediger</button>
                      {(t.prize || t.prizeShots) && <button onClick={() => setAwardFor(t.id)} className="btn-ghost bg-white py-1">🏆 Del ut premie</button>}
                    </div>
                  )}
                </div>
                <span className="chip bg-white text-fjord-700">{t.points}p</span>
              </li>
            );
          })}
          {!tasks.length && <Empty icon="📝">Ingen oppgaver ennå.</Empty>}
        </ul>
        {isOrg && <AddTask sidequestId={sq.id} update={update} published={sq.published} />}
      </section>
      {editTask && s.tasks.find((t) => t.id === editTask) && (
        <Sheet title="Rediger oppgave" close={() => setEditTask(null)}>
          <TaskForm sidequestId={sq.id} initial={s.tasks.find((t) => t.id === editTask)!} submitLabel="Lagre" cancel={() => setEditTask(null)}
            save={(t) => { update((d) => ({ ...d, tasks: d.tasks.map((x) => x.id === t.id ? t : x) })); setEditTask(null); setToast("✓ Oppgaven er oppdatert"); }}
            remove={() => {
              if (!confirm("Slette oppgaven?")) return;
              update((d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== editTask), manualDone: d.manualDone.filter((x) => x.taskId !== editTask), logs: d.logs.filter((x) => x.taskId !== editTask), awards: d.awards.filter((x) => x.taskId !== editTask) }));
              setEditTask(null);
            }} />
        </Sheet>
      )}
      {awardFor && s.tasks.find((t) => t.id === awardFor) && (
        <Sheet title="Del ut premie" close={() => setAwardFor(null)}>
          <AwardForm s={s} sq={sq} task={s.tasks.find((t) => t.id === awardFor)!} update={update} />
        </Sheet>
      )}

      {tasks.some((t) => t.rule === "workout") && (
        <section className="card">
          <SectionTitle title="Prøv: få en økt fra Strava" sub="I den ekte appen skjer dette av seg selv når du laster opp en økt" action={<PoweredByStrava />} />
          <div className="grid grid-cols-2 gap-2">
            {SIM.map((x) => <button key={x.label} onClick={() => simulate(x)} className="btn-ghost justify-start py-3">{x.label}</button>)}
          </div>
        </section>
      )}

      <section className="card">
        <SectionTitle title="Poengliste" />
        <ol className="flex flex-col gap-1">
          {board.map((r, i) => (
            <li key={r.p.id} className={`flex items-center gap-3 rounded-2xl px-2 py-2 ${r.p.id === me ? "bg-fjord-50" : ""}`}>
              <span className="w-6 text-center text-sm font-bold text-slate-600">{i < 3 && r.points > 0 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
              <Avatar name={r.p.name} size={34} />
              <span className={`flex-1 ${r.p.id === me ? "font-bold" : "font-medium"}`}>{r.p.name}</span>
              <span className="text-xs text-slate-600">{r.done} oppg.</span>
              <span className="w-14 text-right font-display font-bold">{r.points} p</span>
            </li>
          ))}
        </ol>
      </section>

      {usesWorkouts(tasks) && (
        <>
          <section className="card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="h2">{metric === "km" ? "Kilometer" : "Aktive minutter"}</h2>
              <div className="flex flex-wrap gap-2 text-sm font-semibold">
                <div className="flex rounded-full bg-fjord-50 p-1">
                  {(["km", "min"] as const).map((m) => <button key={m} onClick={() => setMetric(m)} className={`min-h-11 rounded-full px-4 ${metric === m ? "bg-white text-fjord-700 shadow-sm" : "text-slate-600"}`}>{m === "km" ? "Km" : "Minutter"}</button>)}
                </div>
                <div className="flex rounded-full bg-fjord-50 p-1">
                  {(["total", "week"] as const).map((p) => <button key={p} onClick={() => setKmPeriod(p)} className={`min-h-11 rounded-full px-4 ${kmPeriod === p ? "bg-white text-fjord-700 shadow-sm" : "text-slate-600"}`}>{p === "total" ? "Totalt" : "Uka"}</button>)}
                </div>
              </div>
            </div>
            <p className="mb-3 rounded-2xl bg-fjord-50 px-3 py-2 text-sm">Gjengen til sammen: <b>{metric === "km" ? `${km(kbTotal)} km` : duration(kbTotal)}</b></p>
            <ol className="flex flex-col gap-2">
              {kb.map((r) => (
                <li key={r.p.id} className="flex items-center gap-3">
                  <Avatar name={r.p.name} size={30} />
                  <div className="flex-1">
                    <div className="flex justify-between text-sm"><span className="font-medium">{r.p.name}</span><span className="font-display font-bold">{metric === "km" ? `${km(r.m)} km` : duration(r.sec)}</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fjord-100/70"><div className="h-full rounded-full bg-gradient-to-r from-fjord-400 to-fjord-600" style={{ width: `${(val(r) / kmMax) * 100}%` }} /></div>
                    <p className="mt-0.5 text-xs text-slate-600">{r.n} økter · {metric === "km" ? duration(r.sec) : `${km(r.m)} km`}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section className="card">
            <SectionTitle title="Siste økter" action={<PoweredByStrava />} />
            <ul>
              {feed.map((w) => (
                <li key={w.id} className="flex items-start gap-3 border-t border-fjord-50 py-3 first:border-0">
                  <div className="relative"><Avatar name={nameOf(s, w.userId)} size={38} /><span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-white text-xs shadow-sm">{SPORT_EMOJI[w.sport_type] ?? "💪"}</span></div>
                  <div className="flex-1">
                    <p className="text-sm"><b>{nameOf(s, w.userId).split(" ")[0]}</b> <span className="text-slate-600">· {w.name || sportLabel(w.sport_type)}</span></p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {w.distance_m > 0 && <span className="chip bg-fjord-50 text-fjord-700">{km(w.distance_m)} km</span>}
                      <span className="chip bg-fjord-50 text-fjord-700">{duration(w.moving_time_s)}</span>
                      <span className="text-xs text-slate-600">{fmtDate(w.started_at, { weekday: "short", day: "numeric", month: "short" })}</span>
                    </div>
                    {w.source === "strava" && <span className="text-xs font-bold text-[#c23d00] underline">View on Strava</span>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}

function AddTask({ sidequestId, update, published }: { sidequestId: string; update: (f: (d: DemoState) => DemoState) => void; published: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button onClick={() => setOpen(true)} className="btn-ghost mt-3 w-full py-3">+ Ny oppgave</button>;
  return (
    <div className="mt-3 rounded-2xl bg-fjord-50 p-4">
      <TaskForm sidequestId={sidequestId} submitLabel="Legg til" cancel={() => setOpen(false)} save={(t) => {
        update((d) => { const n = { ...d, tasks: [...d.tasks, t] }; return published ? notify(n, "📝", `Ny oppgave: ${t.title}`) : n; });
        setOpen(false);
      }} />
    </div>
  );
}

function TaskForm({ sidequestId, initial, save, cancel, remove, submitLabel }: {
  sidequestId: string; initial?: DemoTask; save: (t: DemoTask) => void; cancel: () => void; remove?: () => void; submitLabel: string;
}) {
  const [rule, setRule] = useState<DemoTask["rule"]>(initial?.rule ?? "manual");
  const [source, setSource] = useState<"manual" | "workout">(initial?.recurring?.source ?? "workout");
  const c = initial?.criteria ?? {};
  const showWorkout = rule === "workout" || (rule === "recurring" && source === "workout");
  return (
    <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const n = (k: string) => { const v = Number(String(f.get(k) ?? "").replace(",", ".")); return v > 0 ? v : undefined; };
      const sport = String(f.get("sport") ?? "");
      const base = { sports: sport ? [sport] : [], min_km: n("min_km"), min_minutes: n("min_minutes") };
      const criteria: WorkoutCriteria = rule === "workout"
        ? { ...base, count: n("count"), sum_km: n("sum_km"), sum_minutes: n("sum_minutes"), window: f.get("window") === "week" ? "week" : "total", repeat: f.get("window") === "week" && f.get("repeat") === "on" }
        : rule === "recurring" && source === "workout" ? base : {};
      save({
        id: initial?.id ?? uid(), sidequestId, title: String(f.get("title")).trim(), points: n("points") ?? 0, rule, criteria,
        recurring: rule === "recurring" ? { times: n("times") ?? 1, per: f.get("per") === "month" ? "month" : "week", source } : undefined,
        prize: String(f.get("prize") ?? "").trim() || undefined, prizeShots: n("prizeShots"),
      });
    }}>
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <label className="block"><span className="label">Oppgave</span><input name="title" required defaultValue={initial?.title} className="input bg-white" placeholder="F.eks. Løp en halvmaraton" /></label>
        <label className="block"><span className="label">Poeng</span><input name="points" type="number" min="0" defaultValue={initial?.points ?? 1} className="input bg-white" /></label>
      </div>
      <div className="flex rounded-full bg-white p-1 text-sm font-semibold">
        {([["manual", "Kryss av"], ["workout", "⚡ Fra økter"], ["recurring", "🔁 Gjentakende"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setRule(k)} className={`seg ${rule === k ? "bg-fjord-600 text-white" : "text-slate-600"}`}>{l}</button>
        ))}
      </div>
      {rule === "recurring" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">Antall ganger</span><input name="times" type="number" min="1" required defaultValue={initial?.recurring?.times ?? 3} className="input bg-white" /></label>
            <label className="block"><span className="label">Per</span><select name="per" defaultValue={initial?.recurring?.per ?? "week"} className="input bg-white"><option value="week">Uke</option><option value="month">Måned</option></select></label>
          </div>
          <div className="flex rounded-full bg-white p-1 text-sm font-semibold">
            <button type="button" onClick={() => setSource("workout")} className={`seg ${source === "workout" ? "bg-fjord-600 text-white" : "text-slate-600"}`}>Økter fra Strava teller</button>
            <button type="button" onClick={() => setSource("manual")} className={`seg ${source === "manual" ? "bg-fjord-600 text-white" : "text-slate-600"}`}>Kryss av hver gang</button>
          </div>
          <p className="text-xs text-slate-600">Poengene gis for hver {"uke/måned"} deltakeren klarer målet, så lenge sidequesten varer.</p>
        </>
      )}
      {showWorkout && (
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">Aktivitet</span><select name="sport" defaultValue={c.sports?.[0] ?? ""} className="input bg-white"><option value="">Alle</option>{Object.entries(SPORT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {rule === "workout" && <label className="block"><span className="label">Periode</span><select name="window" defaultValue={c.window ?? "total"} className="input bg-white"><option value="total">Hele perioden</option><option value="week">Innenfor én uke</option></select></label>}
          <label className="block"><span className="label">Min. km per økt</span><input name="min_km" inputMode="decimal" defaultValue={c.min_km ?? ""} className="input bg-white" /></label>
          <label className="block"><span className="label">Min. minutter per økt</span><input name="min_minutes" inputMode="numeric" defaultValue={c.min_minutes ?? ""} className="input bg-white" /></label>
          {rule === "workout" && <>
            <label className="block"><span className="label">Antall økter</span><input name="count" inputMode="numeric" placeholder="1" defaultValue={c.count ?? ""} className="input bg-white" /></label>
            <label className="block"><span className="label">Km til sammen</span><input name="sum_km" inputMode="decimal" defaultValue={c.sum_km ?? ""} className="input bg-white" /></label>
            <label className="block"><span className="label">Minutter til sammen</span><input name="sum_minutes" inputMode="numeric" defaultValue={c.sum_minutes ?? ""} className="input bg-white" /></label>
            <label className="col-span-2 flex items-start gap-2 text-sm"><input type="checkbox" name="repeat" defaultChecked={!!c.repeat} className="mt-1" /> <span>Poeng for hver uke målet nås <span className="block text-xs text-slate-600">Gjelder når perioden er «Innenfor én uke». Ukene går fra mandag til søndag.</span></span></label>
          </>}
        </div>
      )}
      <div className="grid grid-cols-[1fr_6.5rem] gap-3">
        <label className="block"><span className="label">Premie (valgfritt)</span><input name="prize" defaultValue={initial?.prize ?? ""} placeholder="F.eks. Slipper oppvasken" className="input bg-white" /></label>
        <label className="block"><span className="label">🥃 å dele ut</span><input name="prizeShots" type="number" min="0" defaultValue={initial?.prizeShots ?? ""} placeholder="0" className="input bg-white" /></label>
      </div>
      <FormButtons submitLabel={submitLabel} cancel={cancel} remove={remove} />
    </form>
  );
}

function AwardForm({ s, sq, task, update }: { s: DemoState; sq: DemoSidequest; task: DemoTask; update: (f: (d: DemoState) => DemoState) => void }) {
  const awarded = s.awards.filter((a) => a.taskId === task.id);
  const board = s.people.map((p) => ({ p, pts: taskPoints(s, task, p.id, sq) })).sort((a, b) => b.pts - a.pts);
  const prize = [task.prize, task.prizeShots ? `${task.prizeShots} straffeshots å dele ut` : ""].filter(Boolean).join(" + ");
  return (
    <div className="grid gap-3">
      <p className="rounded-2xl bg-sun-300/40 p-3 text-sm"><b>«{task.title}»</b><br />🏆 {prize}</p>
      <p className="muted">Velg hvem som får premien. Vinneren kan dele ut straffeshotsene sine under «Gjengen».</p>
      <ul className="divide-y divide-fjord-50">
        {board.map(({ p, pts }) => {
          const a = awarded.find((x) => x.userId === p.id);
          return (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <Avatar name={p.name} size={30} />
              <span className="flex-1 text-sm"><b>{p.name}</b> <span className="text-slate-600">· {pts} p</span></span>
              {a ? (
                <button onClick={() => update((d) => ({ ...d, awards: d.awards.filter((x) => x.id !== a.id) }))} className="chip min-h-11 px-3.5 bg-emerald-50 text-emerald-700">🏆 Vinner · angre</button>
              ) : (
                <button onClick={() => update((d) => notify({ ...d, awards: [...d.awards, { id: uid(), taskId: task.id, userId: p.id, at: new Date().toISOString() }] }, "🏆",
                  `${first(d, p.id)} vant premien i «${task.title}»: ${prize}`))} className="btn-ghost py-1">Gi premie</button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SidequestForm({ initial, save, cancel, remove, submitLabel }: { initial?: DemoSidequest; save: (sq: DemoSidequest) => void; cancel: () => void; remove?: () => void; submitLabel: string }) {
  return (
    <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      save({
        id: initial?.id ?? uid(), title: String(f.get("title")).trim(), emoji: String(f.get("emoji") || "⭐"), description: String(f.get("description") ?? ""),
        starts_on: String(f.get("starts_on")), ends_on: String(f.get("ends_on")),
        published: f.get("published") === "on",
      });
    }}>
      <div className="grid grid-cols-[4.5rem_1fr] gap-3">
        <label className="block"><span className="label">Ikon</span><input name="emoji" defaultValue={initial?.emoji ?? "⭐"} className="input text-center" /></label>
        <label className="block"><span className="label">Tittel</span><input name="title" required defaultValue={initial?.title} placeholder="F.eks. Fotojakt" className="input" /></label>
      </div>
      <label className="block"><span className="label">Beskrivelse</span><input name="description" defaultValue={initial?.description} className="input" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="label">Fra</span><input type="date" name="starts_on" required defaultValue={initial?.starts_on ?? new Date().toISOString().slice(0, 10)} className="input min-w-0" /></label>
        <label className="block"><span className="label">Til</span><input type="date" name="ends_on" required defaultValue={initial?.ends_on ?? "2027-09-15"} className="input min-w-0" /></label>
      </div>
      <p className="text-xs text-slate-600">Oppgavene legger du til etterpå. Løses en oppgave av treningsøkter, får sidequesten også km-liste og økter.</p>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="published" defaultChecked={initial?.published ?? true} /> Synlig for deltakerne</label>
      <FormButtons submitLabel={submitLabel} cancel={cancel} remove={remove} />
    </form>
  );
}

function FormButtons({ submitLabel, cancel, remove }: { submitLabel: string; cancel?: () => void; remove?: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button className="btn flex-1">{submitLabel}</button>
      {cancel && <button type="button" onClick={cancel} className="btn-ghost">Avbryt</button>}
      {remove && <button type="button" onClick={remove} className="btn-ghost bg-red-50 text-red-700 hover:bg-red-100">🗑️ Slett</button>}
    </div>
  );
}

/** Ark som glir opp nedenfra (mobil) eller vises midt på (stor skjerm). */
function Sheet({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  return (
    <Modal label={title} close={close} className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold">{title}</h2>
          <button onClick={close} className="btn-icon" aria-label="Lukk">✕</button>
        </div>
        {children}
    </Modal>
  );
}

/** Felles dialog: fokus flyttes inn, Escape lukker, fokus går tilbake etterpå, og siden bak låses. */
function Modal({ label, close, className = "", children }: { label: string; close: () => void; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; prev?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-fjord-950/50 backdrop-blur-sm sm:items-center" onClick={close}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
        className={`max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-white outline-none sm:rounded-3xl ${className}`} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

type PackItem = DemoState["packing"][number];

function Packing({ s, isOrg, update }: { s: DemoState; isOrg: boolean; update: (f: (d: DemoState) => DemoState) => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const items = s.packing.filter((p) => isOrg || p.revealed);
  const cats = [...new Set(items.map((i) => i.category))];
  const allCats = [...new Set(s.packing.map((i) => i.category))];
  const setRevealed = (it: PackItem, on: boolean) => update((d) => {
    const n = { ...d, packing: d.packing.map((p) => p.id === it.id ? { ...p, revealed: on } : p) };
    return on ? notify(n, "🎒", `Ny på pakkelista: ${it.item}`) : n;
  });
  const editing = s.packing.find((p) => p.id === edit);
  return (
    <>
      <p className={`rounded-2xl px-4 py-3 text-sm ${isOrg ? "bg-[#fff1c7] text-fjord-950" : "bg-white text-slate-700 shadow-sm ring-1 ring-fjord-100"}`}>
        {isOrg ? "👁️ Trykk på merket for å avsløre eller skjule. Trykk på ✏️ for å endre eller slette." : "Dette har arrangørene avslørt så langt. Det kan komme mer! 👀"}
      </p>
      {cats.map((c) => (
        <section key={c} className="card">
          <h2 className="h2">{c}</h2>
          <ul className="mt-2 divide-y divide-fjord-50">
            {items.filter((i) => i.category === c).map((it) => (
              <li key={it.id} className="flex items-center gap-2 py-2.5">
                <span className="h-5 w-5 shrink-0 rounded-md ring-2 ring-fjord-200" />
                <span className="ml-1 flex-1 font-medium">{it.item}</span>
                {isOrg && (
                  <>
                    <button onClick={() => setRevealed(it, !it.revealed)}
                      className={`chip min-h-11 px-3.5 ${it.revealed ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{it.revealed ? "👁️ Synlig" : "🔒 Skjult"}</button>
                    <button onClick={() => setEdit(it.id)} className="btn-icon hover:bg-fjord-50 hover:text-fjord-700" aria-label={`Rediger ${it.item}`}>✏️</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!items.length && <div className="card"><Empty icon="🎒">Ingenting på pakkelista ennå.</Empty></div>}
      {isOrg && (
        <div className="card">
          <h2 className="h2 mb-3">Legg til på pakkelista</h2>
          <PackForm cats={allCats} submitLabel="Legg til" save={(it) => update((d) => { const n = { ...d, packing: [...d.packing, it] }; return it.revealed ? notify(n, "🎒", `Ny på pakkelista: ${it.item}`) : n; })} />
        </div>
      )}
      {editing && (
        <Sheet title="Rediger" close={() => setEdit(null)}>
          <PackForm cats={allCats} initial={editing} submitLabel="Lagre" cancel={() => setEdit(null)}
            save={(it) => { update((d) => { const n = { ...d, packing: d.packing.map((p) => p.id === it.id ? it : p) }; return it.revealed && !editing.revealed ? notify(n, "🎒", `Ny på pakkelista: ${it.item}`) : n; }); setEdit(null); }}
            remove={() => { if (confirm(`Fjerne «${editing.item}» fra pakkelista?`)) { update((d) => ({ ...d, packing: d.packing.filter((p) => p.id !== editing.id) })); setEdit(null); } }} />
        </Sheet>
      )}
    </>
  );
}

function PackForm({ cats, initial, save, cancel, remove, submitLabel }: { cats: string[]; initial?: PackItem; save: (it: PackItem) => void; cancel?: () => void; remove?: () => void; submitLabel: string }) {
  return (
    <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault(); const f = new FormData(e.currentTarget);
      save({ id: initial?.id ?? uid(), item: String(f.get("item")).trim(), category: String(f.get("category") ?? "").trim() || "Annet", revealed: f.get("revealed") === "on" });
      if (!initial) e.currentTarget.reset();
    }}>
      <div className="grid grid-cols-[1fr_8rem] gap-3">
        <label className="block"><span className="label">Hva</span><input name="item" required defaultValue={initial?.item} placeholder="F.eks. Hodelykt" className="input" /></label>
        <label className="block"><span className="label">Kategori</span><input name="category" list="pack-cats" defaultValue={initial?.category ?? cats[0] ?? ""} className="input" /></label>
      </div>
      <datalist id="pack-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="revealed" defaultChecked={initial?.revealed ?? false} /> Synlig for deltakerne</label>
      <FormButtons submitLabel={submitLabel} cancel={cancel} remove={remove} />
    </form>
  );
}

function Countdown({ to, now }: { to: string; now: Date }) {
  const ms = new Date(to).getTime() - now.getTime();
  if (ms <= 0) return null;
  const dd = Math.floor(ms / 86_400_000), hh = Math.floor((ms % 86_400_000) / 3_600_000), mm = Math.floor((ms % 3_600_000) / 60_000);
  return (
    <div className="flex gap-2">
      {[[dd, "dager"], [hh, "timer"], [mm, "min"]].map(([v, l]) => (
        <div key={l as string} className="flex-1 rounded-2xl bg-white/15 py-2 text-center">
          <p className="font-display text-2xl font-bold tabular-nums">{v}</p><p className="text-[11px] uppercase tracking-wide opacity-80">{l}</p>
        </div>
      ))}
    </div>
  );
}

const norm = (t: string) => t.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Treff: arrangøren har markert det, eller teksten er lik destinasjonen. */
const isHit = (s: DemoState, g: DemoState["guesses"][number]) => g.hit ?? norm(g.text) === norm(s.destination.name);

function latestGuesses(s: DemoState) {
  const m = new Map<string, DemoState["guesses"][number]>();
  for (const g of [...s.guesses].sort((a, b) => a.at.localeCompare(b.at))) m.set(g.userId, g);
  return m;
}

function GuessCard({ s, me, update, setToast, now }: { s: DemoState; me: string; update: (f: (d: DemoState) => DemoState) => void; setToast: (t: string) => void; now: Date }) {
  const mine = s.guesses.filter((g) => g.userId === me).sort((a, b) => b.at.localeCompare(a.at));
  const others = new Set(s.guesses.filter((g) => g.userId !== me).map((g) => g.userId)).size;
  return (
    <section id="gjett" className="card overflow-hidden p-0">
      <div className="bg-gradient-to-br from-fjord-700 to-fjord-950 p-5 text-white">
        <p className="eyebrow text-sun-300">Gjett destinasjonen</p>
        <p className="mt-1 font-display text-2xl font-bold">Hvor tror du vi skal?</p>
        <p className="mt-1 text-sm text-fjord-200">Destinasjonen avsløres {fmtDate(s.destination.revealAt, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
        <div className="mt-3"><Countdown to={s.destination.revealAt} now={now} /></div>
      </div>
      <div className="p-5">
        <form className="flex gap-2" onSubmit={(e) => {
          e.preventDefault(); const f = new FormData(e.currentTarget); const text = String(f.get("guess") ?? "").trim(); if (!text) return;
          update((d) => notify({ ...d, guesses: [...d.guesses, { id: uid(), userId: me, text, at: nowOf(d).toISOString() }] }, "🤔", `${first(d, me)} har ${mine.length ? "endret gjetningen sin" : "gjettet hvor vi skal"}`));
          setToast(`🤞 Gjetningen «${text}» er lagret. Du kan endre den etter hvert som det kommer hint.`);
          e.currentTarget.reset();
        }}>
          <input name="guess" placeholder={mine[0] ? `Nå: ${mine[0].text}` : "F.eks. Lofoten"} className="input" />
          <button className="btn shrink-0">{mine.length ? "Endre" : "Gjett"}</button>
        </form>
        <p className="muted mt-2 text-xs">{others} andre har gjettet. Ingen ser hva du gjetter før avsløringen.</p>
        {mine.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1 text-sm">
            {mine.map((g, i) => (
              <li key={g.id} className={`flex justify-between rounded-xl px-3 py-1.5 ${i === 0 ? "bg-fjord-50 font-semibold" : "text-slate-600 line-through"}`}>
                <span>{g.text}</span><span className="text-xs font-normal">{fmtDate(g.at, { day: "numeric", month: "short" })}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function RevealCard({ s }: { s: DemoState }) {
  const latest = latestGuesses(s);
  const winners = s.people.filter((p) => { const g = latest.get(p.id); return g && isHit(s, g); });
  return (
    <section className="card overflow-hidden p-0">
      <div className="relative overflow-hidden bg-gradient-to-br from-sun-300 via-sun-400 to-amber-500 p-6 text-fjord-950">
        <Mountains className="absolute inset-x-0 bottom-0 h-16 w-full text-fjord-900/30" />
        <p className="eyebrow relative">🎉 Avsløringen</p>
        <p className="relative mt-1 font-display text-4xl font-bold leading-tight">Vi skal til {s.destination.name}!</p>
        <p className="relative mt-1 font-medium">{s.destination.tagline}</p>
      </div>
      <div className="p-5">
        <p className="h2">{winners.length ? `🎯 ${winners.map((w) => w.name.split(" ")[0]).join(" og ")} gjettet riktig!` : "Ingen gjettet riktig 😏"}</p>
        <ul className="mt-3 flex flex-col gap-2">
          {s.people.filter((p) => latest.has(p.id)).map((p) => {
            const g = latest.get(p.id)!;
            return (
              <li key={p.id} className="flex items-center gap-3">
                <Avatar name={p.name} size={30} />
                <span className="flex-1 text-sm"><b>{p.name.split(" ")[0]}</b> gjettet <i>{g.text}</i></span>
                {isHit(s, g) && <span className="chip bg-emerald-50 text-emerald-700">Treff</span>}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function DestinationAdmin({ s, update, setToast, now }: { s: DemoState; update: (f: (d: DemoState) => DemoState) => void; setToast: (t: string) => void; now: Date }) {
  const latest = latestGuesses(s);
  const revealed = now.getTime() >= new Date(s.destination.revealAt).getTime();
  return (
    <section className="card">
      <SectionTitle title={`Destinasjon: ${s.destination.name}`} sub={revealed ? "Avslørt for alle" : `Avsløres ${fmtDate(s.destination.revealAt, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`} />
      {!revealed && (
        <div className="mb-4 grid gap-2">
          <label className="label" htmlFor="reveal-at">Avsløres</label>
          <input id="reveal-at" type="datetime-local" className="input min-w-0" defaultValue="2027-09-15T20:00"
            onChange={(e) => e.target.value && update((d) => ({ ...d, destination: { ...d.destination, revealAt: osloToUtc(e.target.value).toISOString() } }))} />
          <button className="btn" onClick={() => {
            update((d) => ({ ...d, destination: { ...d.destination, revealAt: nowOf(d).toISOString() } }));
            setToast("🎉 Destinasjonen er avslørt! Alle får et varsel nå.");
          }}>Avslør nå</button>
        </div>
      )}
      <p className="label">Gjetninger ({latest.size} av {s.people.filter((p) => p.role === "participant").length})</p>
      <ul className="flex flex-col divide-y divide-fjord-50">
        {s.people.filter((p) => p.role === "participant").map((p) => {
          const g = latest.get(p.id);
          return (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <Avatar name={p.name} size={30} />
              <span className="flex-1 text-sm"><b>{p.name.split(" ")[0]}</b>{g ? <> · {g.text}</> : <span className="text-slate-600"> · har ikke gjettet</span>}</span>
              {g && (
                <button onClick={() => update((d) => ({ ...d, guesses: d.guesses.map((x) => x.id === g.id ? { ...x, hit: !isHit(d, x) } : x) }))}
                  className={`chip min-h-11 px-3.5 ${isHit(s, g) ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{isHit(s, g) ? "🎯 Treff" : "Marker treff"}</button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NextCard({ item, now, open }: { item: DemoPlanItem; now: Date; open: () => void }) {
  return (
    <button onClick={open} className="card card-link overflow-hidden p-0 text-left">
      <div className="flex items-center gap-4 bg-gradient-to-br from-fjord-600 to-fjord-800 p-5 text-white">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15 text-3xl">{(KINDS[item.kind] ?? "📌").split(" ")[0]}</span>
        <div className="min-w-0 flex-1">
          <p className="eyebrow text-sun-300">Neste · {relTime(startOf(item), now)}</p>
          <p className="font-display text-2xl font-bold">{item.title}</p>
          <p className="text-sm text-fjord-100">kl. {item.time}{item.location ? ` · ${item.location}` : ""}</p>
        </div>
        <span className="text-2xl text-fjord-200">›</span>
      </div>
      <div className="flex items-center justify-between px-5 py-3 text-sm font-semibold text-fjord-700">
        <span>📍 Se sted og veibeskrivelse</span>
      </div>
    </button>
  );
}

function PlanRow({ p, now, isOrg, open }: { p: DemoPlanItem; now: Date; isOrg: boolean; open: () => void }) {
  const visible = isRevealed(p, now);
  return (
    <div className="relative flex gap-3 py-2.5">
      <span className="w-11 shrink-0 pt-0.5 text-right text-sm font-semibold tabular-nums text-slate-600">{p.time}</span>
      <span className="relative z-10 mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-white"><span className="h-2.5 w-2.5 rounded-full bg-fjord-500 ring-4 ring-fjord-100" /></span>
      <button onClick={open} className="min-h-11 min-w-0 flex-1 text-left">
        <p className="font-semibold">{p.title}</p>
        {p.location && <p className="text-sm text-slate-600">📍 {p.location}</p>}
        <div className="mt-1 flex flex-wrap gap-1.5">
          <span className="chip bg-fjord-50 text-fjord-700">{KINDS[p.kind] ?? p.kind}</span>
          {isOrg && <span className={`chip ${visible ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{visible ? "👁️ Synlig nå" : `🔒 ${revealLabel(p.reveal, p.revealMin)}`}</span>}
        </div>
      </button>
      <span aria-hidden className="pt-1 text-slate-400">›</span>
    </div>
  );
}

function DayList({ items, now, isOrg, openPlace, edit }: { items: DemoPlanItem[]; now: Date; isOrg: boolean; openPlace: (id: string) => void; edit?: (id: string) => void }) {
  const days = [...new Set(items.map((p) => p.day))].sort();
  return (
    <>
      {days.map((day) => (
        <section key={day} className="card">
          <div className="mb-2 flex items-baseline gap-2"><h2 className="h2 capitalize">{fmtDate(day, { weekday: "long", day: "numeric", month: "long" })}</h2></div>
          <ul className="relative flex flex-col before:absolute before:bottom-4 before:left-[4.2rem] before:top-4 before:w-px before:bg-fjord-100">
            {items.filter((p) => p.day === day).sort((a, b) => a.time.localeCompare(b.time)).map((p) => (
              <li key={p.id} className="flex items-start">
                <div className="min-w-0 flex-1"><PlanRow p={p} now={now} isOrg={isOrg} open={() => openPlace(p.id)} /></div>
                {edit && <button onClick={() => edit(p.id)} className="btn-icon mt-2 hover:bg-fjord-50 hover:text-fjord-700" aria-label={`Rediger ${p.title}`}>✏️</button>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Program({ s, openPlace }: { s: DemoState; openPlace: (id: string) => void }) {
  const now = nowOf(s);
  const visible = s.plan.filter((p) => isRevealed(p, now));
  const hidden = s.plan.length - visible.length;
  return (
    <>
      <p className="rounded-2xl bg-white px-4 py-3 text-sm text-slate-700 shadow-sm ring-1 ring-fjord-100">
        Programmet avsløres litt etter litt. Når noe nærmer seg, dukker det opp her med sted og kart.
      </p>
      <DayList items={visible} now={now} isOrg={false} openPlace={openPlace} />
      {hidden > 0 && <div className="card"><Empty icon="🤫">{hidden} punkter til er fortsatt hemmelige.</Empty></div>}
    </>
  );
}

function PlaceSheet({ item, isOrg, now, close, edit, remove }: { item: DemoPlanItem; isOrg: boolean; now: Date; close: () => void; edit: () => void; remove: () => void }) {
  const dir = directionsUrl({ lat: item.lat ?? null, lng: item.lng ?? null, address: item.address ?? null, location: item.location ?? null, map_url: null });
  return (
    <Modal label={item.title} close={close}>
        {item.lat != null && item.lng != null ? (
          <iframe title={`Kart over ${item.location ?? item.title}`} src={embedMapUrl(item.lat, item.lng)} className="h-56 w-full border-0" loading="lazy" />
        ) : (
          <div className="grid h-24 place-items-center bg-fjord-50 text-4xl">{(KINDS[item.kind] ?? "📌").split(" ")[0]}</div>
        )}
        <div className="flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow text-fjord-700">{fmtDate(item.day, { weekday: "long", day: "numeric", month: "long" })} · kl. {item.time} · {relTime(startOf(item), now)}</p>
              <h2 className="mt-1 font-display text-2xl font-bold">{item.title}</h2>
            </div>
            <button onClick={close} className="btn-icon" aria-label="Lukk">✕</button>
          </div>
          {(item.location || item.address) && (
            <div className="rounded-2xl bg-fjord-50 p-4">
              <p className="font-semibold">📍 {item.location}</p>
              {item.address && <p className="text-sm text-slate-600">{item.address}</p>}
            </div>
          )}
          {item.info && <p className="whitespace-pre-wrap">{item.info}</p>}
          {dir && <a href={dir} target="_blank" rel="noopener noreferrer" className="btn">🧭 Veibeskrivelse</a>}
          {isOrg && (
            <div className="rounded-2xl bg-[#fff1c7] p-4 text-sm text-fjord-950">
              <p className="font-semibold">🔒 Bare for arrangører</p>
              <p className="mt-1">{revealLabel(item.reveal, item.revealMin)} · {isRevealed(item, now) ? "deltakerne ser dette nå" : "deltakerne ser ikke dette ennå"}</p>
              {item.note && <p className="mt-1">Notat: {item.note}</p>}
            </div>
          )}
          {isOrg && (
            <div className="flex gap-2">
              <button onClick={edit} className="btn-ghost flex-1 py-3">✏️ Rediger</button>
              <button onClick={remove} className="btn-ghost bg-red-50 py-3 text-red-700 hover:bg-red-100">🗑️ Slett</button>
            </div>
          )}
        </div>
    </Modal>
  );
}

function Plan({ s, update, openPlace, edit }: { s: DemoState; update: (f: (d: DemoState) => DemoState) => void; openPlace: (id: string) => void; edit: (id: string) => void }) {
  const now = nowOf(s);
  return (
    <>
      <p className="flex items-start gap-2 rounded-2xl bg-[#fff1c7] px-4 py-3 text-sm text-fjord-950"><span>🔒</span><span>Deltakerne ser et punkt, med sted og kart, først når det nærmer seg. Trykk ✏️ for å endre eller slette et punkt. Bytt til «Deltaker» og bruk ⏱️ øverst for å se hva de ser.</span></p>
      <DayList items={s.plan} now={now} isOrg openPlace={openPlace} edit={edit} />
      <div className="card">
        <h2 className="h2 mb-3">Legg til i planen</h2>
        <PlanForm s={s} submitLabel="Legg til" save={(item) => update((d) => ({ ...d, plan: [...d.plan, item] }))} />
      </div>
    </>
  );
}

const revealValue = (p: DemoPlanItem) => (p.reveal === "before" ? `before:${p.revealMin}` : p.reveal);

function PlanForm({ s, initial, save, remove, submitLabel }: { s: DemoState; initial?: DemoPlanItem; save: (p: DemoPlanItem) => void; remove?: () => void; submitLabel: string }) {
  const rv = initial ? revealValue(initial) : "before:120";
  const options = REVEAL_OPTIONS.some((o) => o.value === rv) ? REVEAL_OPTIONS : [...REVEAL_OPTIONS, { value: rv, label: revealLabel(initial!.reveal, initial!.revealMin) }];
  return (
    <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault(); const f = new FormData(e.currentTarget);
      const v = (k: string) => String(f.get(k) ?? "").trim() || undefined;
      const coords = parseCoords(v("map"));
      const [reveal, min] = (v("reveal") ?? "before:120").split(":");
      save({
        id: initial?.id ?? uid(), day: v("day")!, time: v("time") ?? "12:00", kind: v("kind") ?? "plan", title: v("title")!,
        location: v("location"), address: v("address"), lat: coords?.lat, lng: coords?.lng, info: v("info"), note: v("note"),
        reveal: reveal as DemoPlanItem["reveal"], revealMin: Number(min ?? 0) || 0,
      });
      if (!initial) e.currentTarget.reset();
    }}>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-3">
        <label className="block min-[360px]:col-span-2"><span className="label">Dag</span><input type="date" name="day" required defaultValue={initial?.day ?? s.trip.starts_on} className="input min-w-0" /></label>
        <label className="block"><span className="label">Klokka</span><input type="time" name="time" required defaultValue={initial?.time} className="input min-w-0" /></label>
      </div>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-[1fr_8.5rem]">
        <label className="block"><span className="label">Hva</span><input name="title" required defaultValue={initial?.title} placeholder="F.eks. Lunsj" className="input" /></label>
        <label className="block"><span className="label">Type</span><select name="kind" defaultValue={initial?.kind ?? "plan"} className="input">{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <label className="block"><span className="label">Sted</span><input name="location" defaultValue={initial?.location} placeholder="F.eks. Kafé Lofoten" className="input" /></label>
        <label className="block"><span className="label">Adresse</span><input name="address" defaultValue={initial?.address} className="input" /></label>
      </div>
      <label className="block"><span className="label">Kart (koordinater eller Google Maps-lenke)</span><input name="map" defaultValue={initial?.lat != null && initial?.lng != null ? `${initial.lat}, ${initial.lng}` : ""} placeholder="68.154, 14.203" className="input" /></label>
      <label className="block"><span className="label">Info til deltakerne</span><textarea name="info" rows={2} defaultValue={initial?.info} className="input" placeholder="Hva de trenger å vite når de kommer dit" /></label>
      <label className="block"><span className="label">Hemmelig notat (bare arrangører)</span><input name="note" defaultValue={initial?.note} className="input" /></label>
      <label className="block"><span className="label">Vis for deltakerne</span>
        <select name="reveal" defaultValue={rv} className="input">{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      <FormButtons submitLabel={submitLabel} remove={remove} />
    </form>
  );
}

function Hints({ s, update, setToast }: { s: DemoState; update: (f: (d: DemoState) => DemoState) => void; setToast: (t: string) => void }) {
  const now = nowOf(s).toISOString();
  const [edit, setEdit] = useState<string | null>(null);
  const editing = s.hints.find((h) => h.id === edit);
  return (
    <>
      <div className="card">
        <h2 className="h2 mb-3">Slipp et hint</h2>
        <HintForm s={s} submitLabel="Lagre hint" save={(h) => {
          update((d) => ({ ...d, hints: [...d.hints, h] }));
          setToast(h.publish_at <= nowOf(s).toISOString() ? "🔔 Hintet er publisert, og alle får et varsel." : `⏰ Hintet slippes ${fmtDate(h.publish_at, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}, med varsel.`);
        }} />
      </div>
      <section className="card">
        <h2 className="h2">Alle hint</h2>
        <ul className="mt-2 divide-y divide-fjord-50">
          {[...s.hints].sort((a, b) => b.publish_at.localeCompare(a.publish_at)).map((h) => (
            <li key={h.id} className="flex gap-3 py-2.5">
              <div className="flex-1">
                <p>{h.body}</p>
                <p className={`chip mt-1.5 ${h.publish_at > now ? "bg-sun-300/50 text-fjord-950" : "bg-emerald-50 text-emerald-700"}`}>
                  {h.publish_at > now ? "⏰ Planlagt " : "✓ Publisert "}{fmtDate(h.publish_at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
              <button onClick={() => setEdit(h.id)} className="btn-icon hover:bg-fjord-50 hover:text-fjord-700" aria-label="Rediger">✏️</button>
            </li>
          ))}
        </ul>
      </section>
      {editing && (
        <Sheet title="Rediger hint" close={() => setEdit(null)}>
          <HintForm s={s} initial={editing} submitLabel="Lagre" cancel={() => setEdit(null)}
            save={(h) => { update((d) => ({ ...d, hints: d.hints.map((x) => x.id === h.id ? h : x) })); setEdit(null); }}
            remove={() => { if (confirm("Slette hintet?")) { update((d) => ({ ...d, hints: d.hints.filter((x) => x.id !== editing.id) })); setEdit(null); } }} />
        </Sheet>
      )}
    </>
  );
}

/** «2027-09-15T18:00:00Z» → «2027-09-15T20:00» i norsk tid, til datetime-local. */
const toOsloLocal = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Europe/Oslo" }).slice(0, 16).replace(" ", "T");

function HintForm({ s, initial, save, cancel, remove, submitLabel }: { s: DemoState; initial?: DemoState["hints"][number]; save: (h: DemoState["hints"][number]) => void; cancel?: () => void; remove?: () => void; submitLabel: string }) {
  const [when, setWhen] = useState<"now" | "later">(initial ? "later" : "now");
  return (
    <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault(); const f = new FormData(e.currentTarget);
      const at = when === "now" ? nowOf(s).toISOString() : osloToUtc(String(f.get("at"))).toISOString();
      save({ id: initial?.id ?? uid(), body: String(f.get("body")).trim(), publish_at: at });
      if (!initial) e.currentTarget.reset();
    }}>
      <textarea name="body" required rows={3} defaultValue={initial?.body} className="input" placeholder="F.eks. Ta med noe du tåler å bli våt i 💦" />
      <div className="flex rounded-full bg-fjord-50 p-1 text-sm font-semibold">
        <button type="button" onClick={() => setWhen("now")} className={`seg ${when === "now" ? "bg-fjord-600 text-white" : "text-slate-600"}`}>Slipp nå</button>
        <button type="button" onClick={() => setWhen("later")} className={`seg ${when === "later" ? "bg-fjord-600 text-white" : "text-slate-600"}`}>{initial ? "Tidspunkt" : "Planlegg"}</button>
      </div>
      {when === "later" && <input type="datetime-local" name="at" required aria-label="Når hintet slippes" defaultValue={initial ? toOsloLocal(initial.publish_at) : ""} className="input min-w-0" />}
      <FormButtons submitLabel={submitLabel} cancel={cancel} remove={remove} />
    </form>
  );
}

/** Straffeshots en person kan dele ut: arrangører har ubegrenset, andre får dem som premie. */
function shotsLeft(s: DemoState, userId: string) {
  if (s.people.find((p) => p.id === userId)?.role === "organizer") return Infinity;
  const won = s.awards.reduce((a, w) => a + (w.userId === userId ? s.tasks.find((t) => t.id === w.taskId)?.prizeShots ?? 0 : 0), 0);
  return won - s.shots.filter((x) => x.from === userId).length;
}

function Crew({ s, me, isOrg, update }: { s: DemoState; me: string; isOrg: boolean; update: (f: (d: DemoState) => DemoState) => void }) {
  const [editPerson, setEditPerson] = useState<string | null>(null);
  const [addPerson, setAddPerson] = useState(false);
  const [editShot, setEditShot] = useState<string | null>(null);
  const left = shotsLeft(s, me);
  const person = s.people.find((p) => p.id === editPerson);
  const shot = s.shots.find((x) => x.id === editShot);
  const savePerson = (id: string | undefined, f: FormData) => update((d) => {
    const p = { id: id ?? uid(), name: String(f.get("name")).trim(), role: (f.get("role") === "organizer" ? "organizer" : "participant") as Role };
    return id ? { ...d, people: d.people.map((x) => x.id === id ? p : x) } : notify({ ...d, people: [...d.people, p] }, "👋", `${p.name} er med på turen!`);
  });
  return (
    <>
      <section className="card">
        <SectionTitle title="🥃 Straffeshots" sub={isOrg ? "Arrangører kan dele ut så mange de vil" : left > 0 ? `Du har ${left} å dele ut (premie)` : "Vinn en premie for å få dele ut selv"} />
        {left > 0 && (
          <form className="mb-4 grid gap-2 rounded-2xl bg-fjord-50 p-3" onSubmit={(e) => {
            e.preventDefault(); const f = new FormData(e.currentTarget);
            const to = String(f.get("to")); const reason = String(f.get("reason") ?? "").trim();
            update((d) => notify({ ...d, shots: [{ id: uid(), to, from: me, reason, at: new Date().toISOString() }, ...d.shots] }, "🥃", `${first(d, me)} ga ${first(d, to)} et straffeshot${reason ? `: ${reason}` : ""}`));
            e.currentTarget.reset();
          }}>
            <div className="grid grid-cols-[8rem_1fr] gap-2">
              <select name="to" required aria-label="Hvem skal få straffeshoten" className="input bg-white">{s.people.filter((p) => p.id !== me).map((p) => <option key={p.id} value={p.id}>{p.name.split(" ")[0]}</option>)}</select>
              <input name="reason" placeholder="Hvorfor?" aria-label="Hvorfor" className="input bg-white" />
            </div>
            <button className="btn">Gi straffeshot</button>
          </form>
        )}
        <ul className="flex flex-col divide-y divide-fjord-50">
          {s.shots.map((x) => (
            <li key={x.id} className="flex items-start gap-3 py-2.5">
              <Avatar name={nameOf(s, x.to)} size={32} />
              <div className="min-w-0 flex-1">
                <p className="text-sm"><b>{first(s, x.to)}</b> <span className="text-slate-600">fra {first(s, x.from)}</span></p>
                {x.reason && <p className="text-sm">{x.reason}</p>}
                <p className="text-xs text-slate-600">{fmtDate(x.at, { day: "numeric", month: "short" })}</p>
              </div>
              {(x.to === me || isOrg) && !x.taken ? (
                <button onClick={() => update((d) => notify({ ...d, shots: d.shots.map((y) => y.id === x.id ? { ...y, taken: true } : y) }, "🍻", `${first(d, x.to)} tok straffeshoten sin. Skål!`))} className="chip min-h-11 px-3.5 bg-sun-300/50 text-fjord-950">Skål ✓</button>
              ) : x.taken ? <span className="chip bg-emerald-50 text-emerald-700">Tatt</span> : <span className="chip bg-slate-100 text-slate-600">Venter</span>}
              {isOrg && <button onClick={() => setEditShot(x.id)} className="btn-icon hover:bg-fjord-50 hover:text-fjord-700" aria-label="Rediger">✏️</button>}
            </li>
          ))}
          {!s.shots.length && <Empty icon="🥃">Ingen straffeshots ennå.</Empty>}
        </ul>
      </section>

      <section className="card">
        <SectionTitle title={`Med på turen (${s.people.length})`} action={isOrg && <button onClick={() => setAddPerson(true)} className="btn-ghost">+ Legg til</button>} />
        <ul className="divide-y divide-fjord-50">
          {s.people.map((p) => {
            const owed = s.shots.filter((x) => x.to === p.id && !x.taken).length;
            return (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={p.name} size={40} />
                <div className="flex-1">
                  <p className="font-semibold">{p.name}{p.id === me && <span className="font-normal text-slate-600"> (deg)</span>}</p>
                  <div className="mt-0.5 flex flex-wrap gap-1.5">
                    <span className={`chip ${p.role === "organizer" ? "bg-sun-300/50 text-fjord-950" : "bg-fjord-50 text-fjord-700"}`}>{p.role === "organizer" ? "Arrangør" : "Deltaker"}</span>
                    {owed > 0 && <span className="chip bg-amber-100 text-amber-900">🥃 {owed} til gode</span>}
                  </div>
                </div>
                {isOrg && <button onClick={() => setEditPerson(p.id)} className="btn-icon hover:bg-fjord-50 hover:text-fjord-700" aria-label={`Rediger ${p.name}`}>✏️</button>}
              </li>
            );
          })}
        </ul>
      </section>

      {(addPerson || person) && (
        <Sheet title={person ? "Rediger person" : "Legg til person"} close={() => { setAddPerson(false); setEditPerson(null); }}>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); savePerson(person?.id, new FormData(e.currentTarget)); setAddPerson(false); setEditPerson(null); }}>
            <label className="block"><span className="label">Navn</span><input name="name" required defaultValue={person?.name} className="input" /></label>
            <label className="block"><span className="label">Rolle</span><select name="role" defaultValue={person?.role ?? "participant"} className="input"><option value="participant">Deltaker</option><option value="organizer">Arrangør</option></select></label>
            <FormButtons submitLabel={person ? "Lagre" : "Legg til"} cancel={() => { setAddPerson(false); setEditPerson(null); }}
              remove={person && person.id !== me ? () => { if (confirm(`Fjerne ${person.name} fra turen?`)) { update((d) => ({ ...d, people: d.people.filter((x) => x.id !== person.id) })); setEditPerson(null); } } : undefined} />
          </form>
        </Sheet>
      )}
      {shot && (
        <Sheet title="Rediger straffeshot" close={() => setEditShot(null)}>
          <form className="grid gap-3" onSubmit={(e) => {
            e.preventDefault(); const f = new FormData(e.currentTarget);
            update((d) => ({ ...d, shots: d.shots.map((y) => y.id === shot.id ? { ...y, to: String(f.get("to")), reason: String(f.get("reason") ?? "").trim(), taken: f.get("taken") === "on" } : y) }));
            setEditShot(null);
          }}>
            <label className="block"><span className="label">Til</span><select name="to" defaultValue={shot.to} className="input">{s.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="block"><span className="label">Hvorfor</span><input name="reason" defaultValue={shot.reason} className="input" /></label>
            <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="taken" defaultChecked={shot.taken} /> Tatt</label>
            <FormButtons submitLabel="Lagre" cancel={() => setEditShot(null)}
              remove={() => { if (confirm("Slette straffeshoten?")) { update((d) => ({ ...d, shots: d.shots.filter((y) => y.id !== shot.id) })); setEditShot(null); } }} />
          </form>
        </Sheet>
      )}
    </>
  );
}

function Feed({ s, me }: { s: DemoState; me: string }) {
  const items = feedOf(s, me);
  const seen = new Set(s.seen[me] ?? []);
  return (
    <div className="grid gap-3">
      <InstallHint />
      <ul className="flex flex-col divide-y divide-fjord-50">
        {items.map((n) => (
          <li key={n.id} className="flex gap-3 py-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-fjord-50 text-xl">{n.icon}</span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${!seen.has(n.id) && n.by !== me ? "font-semibold" : ""}`}>{n.text}</p>
              <p className="text-xs text-slate-600">{fmtDate(n.at, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
            </div>
          </li>
        ))}
        {!items.length && <Empty icon="🔔">Ingen varsler ennå.</Empty>}
      </ul>
    </div>
  );
}

function TripForm({ s, update, done }: { s: DemoState; update: (f: (d: DemoState) => DemoState) => void; done: () => void }) {
  return (
    <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault(); const f = new FormData(e.currentTarget); const v = (k: string) => String(f.get(k) ?? "").trim();
      const coords = parseCoords(v("map"));
      update((d) => ({ ...d,
        trip: { name: v("name"), starts_on: v("starts_on"), ends_on: v("ends_on") },
        destination: { ...d.destination, name: v("dest"), tagline: v("tagline"), revealAt: osloToUtc(v("revealAt")).toISOString(), lat: coords?.lat ?? d.destination.lat, lng: coords?.lng ?? d.destination.lng },
      }));
      done();
    }}>
      <label className="block"><span className="label">Navn på turen</span><input name="name" required defaultValue={s.trip.name} className="input" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="label">Fra</span><input type="date" name="starts_on" required defaultValue={s.trip.starts_on} className="input min-w-0" /></label>
        <label className="block"><span className="label">Til</span><input type="date" name="ends_on" required defaultValue={s.trip.ends_on} className="input min-w-0" /></label>
      </div>
      <p className="eyebrow mt-2 text-fjord-700">🔒 Destinasjonen (hemmelig)</p>
      <label className="block"><span className="label">Hvor</span><input name="dest" required defaultValue={s.destination.name} className="input" /></label>
      <label className="block"><span className="label">Undertittel ved avsløringen</span><input name="tagline" defaultValue={s.destination.tagline} className="input" /></label>
      <label className="block"><span className="label">Kart (koordinater)</span><input name="map" defaultValue={`${s.destination.lat}, ${s.destination.lng}`} className="input" /></label>
      <label className="block"><span className="label">Avsløres</span><input type="datetime-local" name="revealAt" required defaultValue={toOsloLocal(s.destination.revealAt)} className="input min-w-0" /></label>
      <FormButtons submitLabel="Lagre" />
    </form>
  );
}

function InstallHint() {
  return (
    <Link href="/installer" className="flex items-center gap-3 rounded-2xl bg-sun-300/50 p-3 text-sm text-fjord-950">
      <span className="text-2xl">📲</span>
      <span className="flex-1">I den ekte appen kommer dette som push-varsler. <b>Slik installerer du appen og slår dem på ›</b></span>
    </Link>
  );
}
