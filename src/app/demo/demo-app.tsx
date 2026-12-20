"use client";
import { useEffect, useMemo, useState } from "react";
import { Avatar, Empty, Mountains, SectionTitle, SPORT_EMOJI } from "@/components/ui";
import { PoweredByStrava } from "@/components/strava";
import { criteriaMet, describeCriteria, type WorkoutCriteria } from "@/lib/task-rules";
import { duration, fmtDate, km, SPORT_LABELS, sportLabel } from "@/lib/util";
import { initialState, ME, type DemoPlanItem, type DemoSidequest, type DemoState, type DemoTask, type Role } from "./data";
import { directionsUrl, embedMapUrl, KINDS, parseCoords, revealLabel, REVEAL_OPTIONS } from "@/lib/plan";
import { osloToUtc } from "@/lib/util";

const KEY = "blatur-demo-v3";
type Tab = "oversikt" | "program" | "sidequests" | "pakkeliste" | "plan" | "hint" | "gjengen";
const uid = () => Math.random().toString(36).slice(2, 9);

export function DemoApp() {
  // Komponenten lastes bare i nettleseren (se client.tsx), så localStorage er tilgjengelig her.
  const [s, setS] = useState<DemoState | null>(() => {
    try {
      const saved = localStorage.getItem(KEY);
      return saved ? (JSON.parse(saved) as DemoState) : initialState();
    } catch { return initialState(); }
  });
  const [tab, setTab] = useState<Tab>("oversikt");
  const [openSq, setOpenSq] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);

  useEffect(() => { if (s) localStorage.setItem(KEY, JSON.stringify(s)); }, [s]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);

  if (!s) return <div className="grid min-h-screen place-items-center text-slate-400">Laster demo …</div>;

  const role = s.role;
  const me = ME[role];
  const isOrg = role === "organizer";
  const update = (fn: (d: DemoState) => DemoState) => setS((prev) => (prev ? fn(prev) : prev));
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
      <div className="sticky top-0 z-30 flex items-center justify-between gap-2 bg-sun-400 px-4 py-2 text-xs font-semibold text-fjord-950">
        <span>🧪 Demo</span>
        <label className="flex items-center gap-1.5">
          <span>⏱️</span>
          <select value={s.clock ?? ""} onChange={(e) => update((d) => ({ ...d, clock: e.target.value || null }))}
            className="rounded-full bg-white/60 px-2 py-1 font-semibold">
            <option value="">I dag</option>
            {CLOCKS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        <button onClick={() => { localStorage.removeItem(KEY); setS(initialState()); go("oversikt"); }} className="rounded-full bg-white/60 px-2.5 py-1">Nullstill</button>
      </div>

      <header className="relative overflow-hidden bg-gradient-to-b from-fjord-950 via-fjord-900 to-fjord-700 pb-12 pt-5 text-white">
        <Mountains className="absolute inset-x-0 bottom-0 h-20 w-full text-fjord-950" />
        <div className="absolute right-6 top-24 h-12 w-12 rounded-full bg-sun-400 opacity-90" aria-hidden />
        <div className="relative mx-auto max-w-2xl px-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-fjord-200">Se appen som</span>
            <div className="flex rounded-full bg-white/10 p-1 text-sm font-semibold backdrop-blur">
              {(["participant", "organizer"] as Role[]).map((r) => (
                <button key={r} onClick={() => switchRole(r)}
                  className={`rounded-full px-3 py-1.5 transition ${role === r ? (r === "organizer" ? "bg-sun-400 text-fjord-950" : "bg-white text-fjord-900") : "text-fjord-100"}`}>
                  {r === "organizer" ? "🔑 Arrangør" : "Deltaker"}
                </button>
              ))}
            </div>
          </div>
          <h1 className="mt-5 font-display text-4xl font-bold tracking-tight">{s.trip.name}</h1>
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
        {tab === "plan" && isOrg && <Plan s={s} update={update} openPlace={setPlace} />}
        {tab === "hint" && isOrg && <Hints s={s} update={update} setToast={setToast} />}
        {tab === "gjengen" && <Crew s={s} me={me} />}
      </main>

      {place && s.plan.find((p) => p.id === place) && (
        <PlaceSheet item={s.plan.find((p) => p.id === place)!} isOrg={isOrg} now={nowOf(s)} close={() => setPlace(null)} />
      )}

      {toast && (
        <div className="fixed inset-x-4 top-12 z-40 mx-auto max-w-md rounded-2xl bg-fjord-950 px-4 py-3 text-sm font-medium text-white shadow-xl">{toast}</div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-fjord-100 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg">
        <ul className="mx-auto flex max-w-2xl">
          {tabs.map((t) => (
            <li key={t.id} className="flex-1">
              <button onClick={() => go(t.id)} className={`flex w-full flex-col items-center gap-0.5 px-1 pb-2 pt-2.5 text-[11px] font-semibold ${tab === t.id ? "text-fjord-600" : "text-slate-400"}`}>
                <span className={`grid h-7 w-12 place-items-center rounded-full text-base ${tab === t.id ? "bg-fjord-100" : "grayscale"}`}>{t.icon}</span>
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
function taskDone(s: DemoState, t: DemoTask, userId: string, sq: DemoSidequest) {
  if (t.rule === "manual") return s.manualDone.some((d) => d.taskId === t.id && d.userId === userId);
  return criteriaMet(t.criteria, s.workouts.filter((w) => w.userId === userId), sq.starts_on, sq.ends_on);
}
function pointsBoard(s: DemoState, sq: DemoSidequest) {
  const tasks = s.tasks.filter((t) => t.sidequestId === sq.id);
  return s.people.map((p) => {
    const done = tasks.filter((t) => taskDone(s, t, p.id, sq));
    return { p, points: done.reduce((a, t) => a + t.points, 0), done: done.length };
  }).sort((a, b) => b.points - a.points || b.done - a.done);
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
              <><p className="eyebrow text-fjord-500">Dag {1 - d} av turen</p><p className="mt-1 font-display text-4xl font-bold">Turen er i gang! 🎉</p></>
            ) : (
              <><p className="eyebrow text-fjord-500">Avreise om</p>
              <p className="mt-1 font-display text-6xl font-bold leading-none tracking-tight">{d}<span className="ml-2 text-2xl font-semibold text-slate-400">{d === 1 ? "dag" : "dager"}</span></p></>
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
        <p className="eyebrow mb-2 px-1 text-fjord-500">Sidequests</p>
        <div className="flex flex-col gap-3">
          {sqs.map((sq) => {
            const tasks = s.tasks.filter((t) => t.sidequestId === sq.id);
            const done = tasks.filter((t) => taskDone(s, t, me, sq));
            const pts = done.reduce((a, t) => a + t.points, 0);
            const max = tasks.reduce((a, t) => a + t.points, 0);
            return (
              <button key={sq.id} onClick={() => openSq(sq.id)} className="card card-link flex items-center gap-4 text-left">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-fjord-50 text-2xl">{sq.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-bold">{sq.title}{!sq.published && <span className="chip ml-2 bg-slate-100 text-slate-500">Skjult</span>}</p>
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
      <p className="rounded-2xl bg-white/70 px-4 py-3 text-sm text-slate-600">Sidequests er utfordringer fram mot turen. Denne gangen trening og turferdigheter, neste gang kanskje noe helt annet.</p>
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
              {sq.showDistance && <span className="chip bg-[#FC5200]/10 text-[#c23d00]">Strava</span>}
              {!sq.published && <span className="chip bg-slate-100 text-slate-500">Skjult for deltakere</span>}
            </div>
          </button>
        );
      })}
      {isOrg && (form ? (
        <form className="card grid gap-3" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const id = uid();
          update((d) => ({ ...d, sidequests: [...d.sidequests, {
            id, title: String(f.get("title")), emoji: String(f.get("emoji") || "⭐"), description: String(f.get("description") ?? ""),
            starts_on: new Date().toISOString().slice(0, 10), ends_on: "2027-09-15", showDistance: f.get("showDistance") === "on", published: f.get("published") === "on",
          }] }));
          setForm(false); open(id);
        }}>
          <h2 className="h2">Ny sidequest</h2>
          <div className="grid grid-cols-[4.5rem_1fr] gap-3">
            <div><label className="label">Ikon</label><input name="emoji" defaultValue="⭐" className="input text-center" /></div>
            <div><label className="label">Tittel</label><input name="title" required placeholder="F.eks. Fotojakt" className="input" /></div>
          </div>
          <div><label className="label">Beskrivelse</label><input name="description" className="input" /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showDistance" /> Vis km-toppliste og treningsfeed</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked /> Synlig for deltakerne</label>
          <div className="flex gap-2"><button className="btn flex-1">Opprett</button><button type="button" onClick={() => setForm(false)} className="btn-ghost">Avbryt</button></div>
        </form>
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
  const kb = useMemo(() => kmBoard(s, sq, kmPeriod === "week" ? monday() : undefined), [s, sq, kmPeriod]);
  const kmMax = Math.max(1, ...kb.map((r) => r.m));
  const myWeekKm = kmBoard(s, sq, monday()).find((r) => r.p.id === me)!.m / 1000;
  const feed = s.workouts.filter((w) => w.started_at >= sq.starts_on).slice(0, 8);

  function simulate(x: (typeof SIM)[number]) {
    const before = tasks.filter((t) => taskDone(s, t, me, sq)).map((t) => t.id);
    const w = { id: uid(), userId: me, sport_type: x.sport, name: x.label.slice(3), distance_m: x.km * 1000, moving_time_s: x.min * 60, started_at: new Date().toISOString(), source: "strava" as const };
    const next = { ...s, workouts: [w, ...s.workouts] };
    const solved = tasks.filter((t) => !before.includes(t.id) && taskDone(next, t, me, sq));
    update(() => next);
    setToast(solved.length ? `🎉 Økt fra Strava! Løste automatisk: ${solved.map((t) => `«${t.title}»`).join(", ")}` : "Økt fra Strava registrert. Ingen nye oppgaver løst denne gangen.");
  }

  return (
    <>
      <button onClick={back} className="self-start rounded-full bg-white/80 px-3 py-1.5 text-sm font-semibold text-fjord-700 shadow-sm">‹ Alle sidequests</button>
      <section className="card">
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-fjord-500 to-fjord-800 text-3xl">{sq.emoji}</span>
          <div className="flex-1">
            <h2 className="font-display text-2xl font-bold">{sq.title}</h2>
            <p className="muted">{sq.description}</p>
          </div>
        </div>
        {isOrg && (
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={sq.published} onChange={(e) => update((d) => ({ ...d, sidequests: d.sidequests.map((x) => x.id === sq.id ? { ...x, published: e.target.checked } : x) }))} />
            Synlig for deltakerne
          </label>
        )}
      </section>

      <section className="card">
        <SectionTitle title="Oppgaver" sub="Trening løses automatisk når økta kommer fra Strava" />
        <ul className="flex flex-col gap-2">
          {tasks.map((t) => {
            const done = taskDone(s, t, me, sq);
            const others = s.people.filter((p) => p.id !== me && taskDone(s, t, p.id, sq));
            return (
              <li key={t.id} className={`flex items-start gap-3 rounded-2xl p-3 ${done ? "bg-emerald-50" : "bg-fjord-50"}`}>
                {t.rule === "manual" ? (
                  <button aria-label={done ? "Angre" : "Kryss av"} onClick={() => update((d) => ({ ...d, manualDone: done ? d.manualDone.filter((x) => !(x.taskId === t.id && x.userId === me)) : [...d.manualDone, { taskId: t.id, userId: me }] }))}
                    className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-sm font-bold ${done ? "bg-emerald-500 text-white" : "bg-white ring-2 ring-fjord-200"}`}>{done ? "✓" : ""}</button>
                ) : (
                  <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-sm ${done ? "bg-emerald-500 text-white" : "bg-white ring-2 ring-dashed ring-[#FC5200]/40"}`}>{done ? "✓" : "⚡"}</span>
                )}
                <div className="min-w-0 flex-1">
                  <p className={`font-semibold ${done ? "text-emerald-900" : ""}`}>{t.title}</p>
                  <p className="text-xs text-slate-500">{t.rule === "workout" ? `⚡ Løses automatisk: ${describeCriteria(t.criteria)}` : "Kryss av selv når du har gjort det"}</p>
                  {others.length > 0 && (
                    <div className="mt-1.5 flex items-center gap-1">
                      <div className="flex -space-x-2">{others.slice(0, 5).map((p) => <Avatar key={p.id} name={p.name} size={22} />)}</div>
                      <span className="text-xs text-slate-500">{others.length === 1 ? `${others[0].name.split(" ")[0]} har klart den` : `${others.length} andre har klart den`}</span>
                    </div>
                  )}
                </div>
                <span className="chip bg-white text-fjord-700">{t.points}p</span>
              </li>
            );
          })}
          {!tasks.length && <Empty icon="📝">Ingen oppgaver ennå.</Empty>}
        </ul>
        {isOrg && <AddTask sidequestId={sq.id} update={update} />}
      </section>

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
              <span className="w-6 text-center text-sm font-bold text-slate-400">{i < 3 && r.points > 0 ? ["🥇", "🥈", "🥉"][i] : i + 1}</span>
              <Avatar name={r.p.name} size={34} />
              <span className={`flex-1 ${r.p.id === me ? "font-bold" : "font-medium"}`}>{r.p.name}</span>
              <span className="text-xs text-slate-400">{r.done} oppg.</span>
              <span className="w-14 text-right font-display font-bold">{r.points} p</span>
            </li>
          ))}
        </ol>
      </section>

      {sq.showDistance && (
        <>
          {sq.weeklyGoalKm && (
            <section className="card">
              <div className="flex items-end justify-between">
                <div><p className="eyebrow text-fjord-500">Ukesmålet ditt</p><p className="mt-1 font-display text-3xl font-bold">{km(myWeekKm * 1000)} <span className="text-lg font-semibold text-slate-400">/ {sq.weeklyGoalKm} km</span></p></div>
                <span className="text-3xl">{myWeekKm >= sq.weeklyGoalKm ? "🏆" : "🎯"}</span>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-fjord-50"><div className="h-full rounded-full bg-gradient-to-r from-fjord-400 to-fjord-600" style={{ width: `${Math.min(100, (myWeekKm / sq.weeklyGoalKm) * 100)}%` }} /></div>
            </section>
          )}
          <section className="card">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="h2">Kilometer</h2>
              <div className="flex rounded-full bg-fjord-50 p-1 text-sm font-semibold">
                {(["total", "week"] as const).map((p) => <button key={p} onClick={() => setKmPeriod(p)} className={`rounded-full px-3 py-1.5 ${kmPeriod === p ? "bg-white text-fjord-700 shadow-sm" : "text-slate-500"}`}>{p === "total" ? "Totalt" : "Uka"}</button>)}
              </div>
            </div>
            <ol className="flex flex-col gap-2">
              {kb.map((r) => (
                <li key={r.p.id} className="flex items-center gap-3">
                  <Avatar name={r.p.name} size={30} />
                  <div className="flex-1">
                    <div className="flex justify-between text-sm"><span className="font-medium">{r.p.name}</span><span className="font-display font-bold">{km(r.m)} km</span></div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fjord-100/70"><div className="h-full rounded-full bg-gradient-to-r from-fjord-400 to-fjord-600" style={{ width: `${(r.m / kmMax) * 100}%` }} /></div>
                    <p className="mt-0.5 text-xs text-slate-400">{r.n} økter · {duration(r.sec)}</p>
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
                    <p className="text-sm"><b>{nameOf(s, w.userId).split(" ")[0]}</b> <span className="text-slate-500">· {w.name || sportLabel(w.sport_type)}</span></p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {w.distance_m > 0 && <span className="chip bg-fjord-50 text-fjord-700">{km(w.distance_m)} km</span>}
                      <span className="chip bg-fjord-50 text-fjord-700">{duration(w.moving_time_s)}</span>
                      <span className="text-xs text-slate-400">{fmtDate(w.started_at, { weekday: "short", day: "numeric", month: "short" })}</span>
                    </div>
                    {w.source === "strava" && <span className="text-xs font-bold text-[#FC5200] underline">View on Strava</span>}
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

function AddTask({ sidequestId, update }: { sidequestId: string; update: (f: (d: DemoState) => DemoState) => void }) {
  const [open, setOpen] = useState(false);
  const [rule, setRule] = useState<"manual" | "workout">("manual");
  if (!open) return <button onClick={() => setOpen(true)} className="btn-ghost mt-3 w-full py-3">+ Ny oppgave</button>;
  return (
    <form className="mt-3 grid gap-3 rounded-2xl bg-fjord-50 p-4" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const n = (k: string) => { const v = Number(String(f.get(k) ?? "").replace(",", ".")); return v > 0 ? v : undefined; };
      const sport = String(f.get("sport") ?? "");
      const criteria: WorkoutCriteria = rule === "workout"
        ? { sports: sport ? [sport] : [], min_km: n("min_km"), min_minutes: n("min_minutes"), count: n("count"), sum_km: n("sum_km"), window: f.get("window") === "week" ? "week" : "total" }
        : {};
      update((d) => ({ ...d, tasks: [...d.tasks, { id: uid(), sidequestId, title: String(f.get("title")), points: n("points") ?? 1, rule, criteria }] }));
      setOpen(false);
    }}>
      <div className="grid grid-cols-[1fr_5rem] gap-3">
        <div><label className="label">Oppgave</label><input name="title" required className="input bg-white" placeholder="F.eks. Løp en halvmaraton" /></div>
        <div><label className="label">Poeng</label><input name="points" type="number" min="0" defaultValue={1} className="input bg-white" /></div>
      </div>
      <div className="flex rounded-full bg-white p-1 text-sm font-semibold">
        <button type="button" onClick={() => setRule("manual")} className={`flex-1 rounded-full py-1.5 ${rule === "manual" ? "bg-fjord-600 text-white" : "text-slate-500"}`}>Kryss av selv</button>
        <button type="button" onClick={() => setRule("workout")} className={`flex-1 rounded-full py-1.5 ${rule === "workout" ? "bg-fjord-600 text-white" : "text-slate-500"}`}>⚡ Fra trening</button>
      </div>
      {rule === "workout" && (
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Aktivitet</label><select name="sport" className="input bg-white"><option value="">Alle</option>{Object.entries(SPORT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Periode</label><select name="window" className="input bg-white"><option value="total">Hele perioden</option><option value="week">Innenfor én uke</option></select></div>
          <div><label className="label">Min. km per økt</label><input name="min_km" inputMode="decimal" className="input bg-white" /></div>
          <div><label className="label">Min. minutter per økt</label><input name="min_minutes" inputMode="numeric" className="input bg-white" /></div>
          <div><label className="label">Antall økter</label><input name="count" inputMode="numeric" placeholder="1" className="input bg-white" /></div>
          <div><label className="label">Km til sammen</label><input name="sum_km" inputMode="decimal" className="input bg-white" /></div>
        </div>
      )}
      <div className="flex gap-2"><button className="btn flex-1">Legg til</button><button type="button" onClick={() => setOpen(false)} className="btn-ghost">Avbryt</button></div>
    </form>
  );
}

function Packing({ s, isOrg, update }: { s: DemoState; isOrg: boolean; update: (f: (d: DemoState) => DemoState) => void }) {
  const items = s.packing.filter((p) => isOrg || p.revealed);
  const cats = [...new Set(items.map((i) => i.category))];
  return (
    <>
      <p className={`rounded-2xl px-4 py-3 text-sm ${isOrg ? "bg-[#fff1c7] text-fjord-950" : "bg-white/70 text-slate-600"}`}>
        {isOrg ? "👁️ Trykk på merket for å avsløre eller skjule et element for deltakerne." : "Dette har arrangørene avslørt så langt. Det kan komme mer! 👀"}
      </p>
      {cats.map((c) => (
        <section key={c} className="card">
          <h2 className="h2">{c}</h2>
          <ul className="mt-2 divide-y divide-fjord-50">
            {items.filter((i) => i.category === c).map((it) => (
              <li key={it.id} className="flex items-center gap-3 py-2.5">
                <span className="h-5 w-5 shrink-0 rounded-md ring-2 ring-fjord-200" />
                <span className="flex-1 font-medium">{it.item}</span>
                {isOrg && (
                  <button onClick={() => update((d) => ({ ...d, packing: d.packing.map((p) => p.id === it.id ? { ...p, revealed: !p.revealed } : p) }))}
                    className={`chip ${it.revealed ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{it.revealed ? "👁️ Synlig" : "🔒 Skjult"}</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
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
          update((d) => ({ ...d, guesses: [...d.guesses, { id: uid(), userId: me, text, at: nowOf(d).toISOString() }] }));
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
              <li key={g.id} className={`flex justify-between rounded-xl px-3 py-1.5 ${i === 0 ? "bg-fjord-50 font-semibold" : "text-slate-400 line-through"}`}>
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
          <label className="label">Avsløres</label>
          <input type="datetime-local" className="input min-w-0" defaultValue="2027-09-15T20:00"
            onChange={(e) => e.target.value && update((d) => ({ ...d, destination: { ...d.destination, revealAt: osloToUtc(e.target.value).toISOString() } }))} />
          <button className="btn" onClick={() => {
            update((d) => ({ ...d, destination: { ...d.destination, revealAt: nowOf(d).toISOString() } }));
            setToast("🎉 Destinasjonen er avslørt! I den ekte appen får alle et push-varsel nå.");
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
              <span className="flex-1 text-sm"><b>{p.name.split(" ")[0]}</b>{g ? <> · {g.text}</> : <span className="text-slate-400"> · har ikke gjettet</span>}</span>
              {g && (
                <button onClick={() => update((d) => ({ ...d, guesses: d.guesses.map((x) => x.id === g.id ? { ...x, hit: !isHit(d, x) } : x) }))}
                  className={`chip ${isHit(s, g) ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{isHit(s, g) ? "🎯 Treff" : "Marker treff"}</button>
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
    <li className="relative flex gap-3 py-2.5">
      <span className="w-11 shrink-0 pt-0.5 text-right text-sm font-semibold tabular-nums text-slate-500">{p.time}</span>
      <span className="relative z-10 mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-white"><span className="h-2.5 w-2.5 rounded-full bg-fjord-500 ring-4 ring-fjord-100" /></span>
      <button onClick={open} className="min-w-0 flex-1 text-left">
        <p className="font-semibold">{p.title}</p>
        {p.location && <p className="text-sm text-slate-500">📍 {p.location}</p>}
        <div className="mt-1 flex flex-wrap gap-1.5">
          <span className="chip bg-fjord-50 text-fjord-700">{KINDS[p.kind] ?? p.kind}</span>
          {isOrg && <span className={`chip ${visible ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{visible ? "👁️ Synlig nå" : `🔒 ${revealLabel(p.reveal, p.revealMin)}`}</span>}
        </div>
      </button>
      <span className="pt-1 text-slate-300">›</span>
    </li>
  );
}

function DayList({ items, now, isOrg, openPlace, update }: { items: DemoPlanItem[]; now: Date; isOrg: boolean; openPlace: (id: string) => void; update?: (f: (d: DemoState) => DemoState) => void }) {
  const days = [...new Set(items.map((p) => p.day))].sort();
  return (
    <>
      {days.map((day) => (
        <section key={day} className="card">
          <div className="mb-2 flex items-baseline gap-2"><h2 className="h2 capitalize">{fmtDate(day, { weekday: "long", day: "numeric", month: "long" })}</h2></div>
          <ul className="relative flex flex-col before:absolute before:bottom-4 before:left-[4.2rem] before:top-4 before:w-px before:bg-fjord-100">
            {items.filter((p) => p.day === day).sort((a, b) => a.time.localeCompare(b.time)).map((p) => (
              <div key={p.id} className="flex items-start">
                <div className="flex-1"><PlanRow p={p} now={now} isOrg={isOrg} open={() => openPlace(p.id)} /></div>
                {update && <button onClick={() => update((d) => ({ ...d, plan: d.plan.filter((x) => x.id !== p.id) }))} className="btn-icon mt-2" aria-label="Slett">✕</button>}
              </div>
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
      <p className="rounded-2xl bg-white/70 px-4 py-3 text-sm text-slate-600">
        Programmet avsløres litt etter litt. Når noe nærmer seg, dukker det opp her med sted og kart.
      </p>
      <DayList items={visible} now={now} isOrg={false} openPlace={openPlace} />
      {hidden > 0 && <div className="card"><Empty icon="🤫">{hidden} punkter til er fortsatt hemmelige.</Empty></div>}
    </>
  );
}

function PlaceSheet({ item, isOrg, now, close }: { item: DemoPlanItem; isOrg: boolean; now: Date; close: () => void }) {
  const dir = directionsUrl({ lat: item.lat ?? null, lng: item.lng ?? null, address: item.address ?? null, location: item.location ?? null, map_url: null });
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-fjord-950/50 backdrop-blur-sm sm:items-center" onClick={close}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        {item.lat != null && item.lng != null ? (
          <iframe title={`Kart over ${item.location ?? item.title}`} src={embedMapUrl(item.lat, item.lng)} className="h-56 w-full border-0" loading="lazy" />
        ) : (
          <div className="grid h-24 place-items-center bg-fjord-50 text-4xl">{(KINDS[item.kind] ?? "📌").split(" ")[0]}</div>
        )}
        <div className="flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow text-fjord-500">{fmtDate(item.day, { weekday: "long", day: "numeric", month: "long" })} · kl. {item.time} · {relTime(startOf(item), now)}</p>
              <h2 className="mt-1 font-display text-2xl font-bold">{item.title}</h2>
            </div>
            <button onClick={close} className="btn-icon" aria-label="Lukk">✕</button>
          </div>
          {(item.location || item.address) && (
            <div className="rounded-2xl bg-fjord-50 p-4">
              <p className="font-semibold">📍 {item.location}</p>
              {item.address && <p className="text-sm text-slate-500">{item.address}</p>}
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
        </div>
      </div>
    </div>
  );
}

function Plan({ s, update, openPlace }: { s: DemoState; update: (f: (d: DemoState) => DemoState) => void; openPlace: (id: string) => void }) {
  const now = nowOf(s);
  return (
    <>
      <p className="flex items-start gap-2 rounded-2xl bg-[#fff1c7] px-4 py-3 text-sm text-fjord-950"><span>🔒</span><span>Deltakerne ser et punkt, med sted og kart, først når det nærmer seg. Bytt til «Deltaker» og bruk ⏱️ øverst for å se det.</span></p>
      <DayList items={s.plan} now={now} isOrg openPlace={openPlace} update={update} />
      <form className="card grid gap-3" onSubmit={(e) => {
        e.preventDefault(); const f = new FormData(e.currentTarget);
        const v = (k: string) => String(f.get(k) ?? "").trim() || undefined;
        const coords = parseCoords(v("map"));
        const [reveal, min] = (v("reveal") ?? "before:120").split(":");
        update((d) => ({ ...d, plan: [...d.plan, {
          id: uid(), day: v("day")!, time: v("time") ?? "12:00", kind: v("kind") ?? "plan", title: v("title")!,
          location: v("location"), address: v("address"), lat: coords?.lat, lng: coords?.lng, info: v("info"), note: v("note"),
          reveal: reveal as DemoPlanItem["reveal"], revealMin: Number(min ?? 0) || 0,
        }] }));
        e.currentTarget.reset();
      }}>
        <h2 className="h2">Legg til i planen</h2>
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2"><label className="label">Dag</label><input type="date" name="day" required defaultValue={s.trip.starts_on} className="input" /></div>
          <div><label className="label">Klokka</label><input type="time" name="time" required className="input" /></div>
        </div>
        <div className="grid grid-cols-[1fr_8.5rem] gap-3">
          <div><label className="label">Hva</label><input name="title" required placeholder="F.eks. Lunsj" className="input" /></div>
          <div><label className="label">Type</label><select name="kind" className="input">{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Sted</label><input name="location" placeholder="F.eks. Kafé Lofoten" className="input" /></div>
          <div><label className="label">Adresse</label><input name="address" className="input" /></div>
        </div>
        <div><label className="label">Kart (koordinater eller Google Maps-lenke)</label><input name="map" placeholder="68.154, 14.203" className="input" /></div>
        <div><label className="label">Info til deltakerne</label><textarea name="info" rows={2} className="input" placeholder="Hva de trenger å vite når de kommer dit" /></div>
        <div><label className="label">Hemmelig notat (bare arrangører)</label><input name="note" className="input" /></div>
        <div><label className="label">Vis for deltakerne</label>
          <select name="reveal" defaultValue="before:120" className="input">{REVEAL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
        <button className="btn">Legg til</button>
      </form>
    </>
  );
}

function Hints({ s, update, setToast }: { s: DemoState; update: (f: (d: DemoState) => DemoState) => void; setToast: (t: string) => void }) {
  const now = nowOf(s).toISOString();
  return (
    <>
      <form className="card grid gap-3" onSubmit={(e) => {
        e.preventDefault(); const f = new FormData(e.currentTarget);
        update((d) => ({ ...d, hints: [...d.hints, { id: uid(), body: String(f.get("body")), publish_at: nowOf(d).toISOString() }] }));
        setToast("🔔 Hintet er publisert. I den ekte appen får alle et push-varsel nå.");
        e.currentTarget.reset();
      }}>
        <h2 className="h2">Slipp et hint</h2>
        <textarea name="body" required rows={3} className="input" placeholder="F.eks. Ta med noe du tåler å bli våt i 💦" />
        <button className="btn">Publiser nå</button>
      </form>
      <section className="card">
        <h2 className="h2">Alle hint</h2>
        <ul className="mt-2 divide-y divide-fjord-50">
          {[...s.hints].sort((a, b) => b.publish_at.localeCompare(a.publish_at)).map((h) => (
            <li key={h.id} className="flex gap-3 py-2.5">
              <div className="flex-1">
                <p>{h.body}</p>
                <p className={`chip mt-1.5 ${h.publish_at > now ? "bg-sun-300/50 text-fjord-950" : "bg-emerald-50 text-emerald-700"}`}>
                  {h.publish_at > now ? "⏰ Planlagt " : "✓ Publisert "}{fmtDate(h.publish_at, { day: "numeric", month: "short" })}
                </p>
              </div>
              <button onClick={() => update((d) => ({ ...d, hints: d.hints.filter((x) => x.id !== h.id) }))} className="btn-icon" aria-label="Slett">✕</button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Crew({ s, me }: { s: DemoState; me: string }) {
  return (
    <section className="card">
      <h2 className="h2">Med på turen ({s.people.length})</h2>
      <ul className="mt-2 divide-y divide-fjord-50">
        {s.people.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2.5">
            <Avatar name={p.name} size={40} />
            <div className="flex-1">
              <p className="font-semibold">{p.name}{p.id === me && <span className="font-normal text-slate-400"> (deg)</span>}</p>
              <p className={`chip mt-0.5 ${p.role === "organizer" ? "bg-sun-300/50 text-fjord-950" : "bg-fjord-50 text-fjord-700"}`}>{p.role === "organizer" ? "Arrangør" : "Deltaker"}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
