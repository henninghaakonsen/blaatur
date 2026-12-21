// Oppdiktede data for demoen. Ingenting her kommer fra eller går til databasen.
import type { WorkoutCriteria } from "@/lib/task-rules";

export type Role = "organizer" | "participant";
export type Person = { id: string; name: string; role: Role };
export type DemoWorkout = { id: string; userId: string; sport_type: string; name: string; distance_m: number; moving_time_s: number; started_at: string; source: "strava" | "manual" };
export type Recurring = { times: number; per: "week" | "month"; source: "manual" | "workout" };
export type DemoTask = {
  id: string; sidequestId: string; title: string; points: number;
  rule: "manual" | "workout" | "recurring"; criteria: WorkoutCriteria;
  recurring?: Recurring;  // «gjør noe X ganger per uke/måned». Poeng gis per fullført periode.
  prize?: string;         // fritekst-premie, f.eks. «Slipper oppvasken»
  prizeShots?: number;    // premie: vinneren får dele ut så mange straffeshots
};
export type DemoShot = { id: string; to: string; from: string; reason: string; at: string; taken?: boolean };
export type DemoNotification = { id: string; at: string; icon: string; text: string; by: string };
export type DemoSidequest = { id: string; title: string; emoji: string; description: string; starts_on: string; ends_on: string; showDistance: boolean; published: boolean; weeklyGoalKm?: number };
export type DemoState = {
  role: Role;
  trip: { name: string; starts_on: string; ends_on: string };
  people: Person[];
  hints: { id: string; body: string; publish_at: string }[];
  plan: DemoPlanItem[];
  clock: string | null; // simulert «nå» (tidsmaskin), null = ekte tid
  destination: { name: string; tagline: string; revealAt: string; lat: number; lng: number };
  guesses: { id: string; userId: string; text: string; at: string; hit?: boolean }[];
  packing: { id: string; item: string; category: string; revealed: boolean }[];
  sidequests: DemoSidequest[];
  tasks: DemoTask[];
  manualDone: { taskId: string; userId: string }[];
  workouts: DemoWorkout[];
  logs: { id: string; taskId: string; userId: string; at: string }[];  // avkrysninger for gjentakende oppgaver
  awards: { id: string; taskId: string; userId: string; at: string }[];  // utdelte premier
  shots: DemoShot[];
  notifications: DemoNotification[];
  seen: Record<string, string[]>;  // varsel-id-er hver person har sett
};

export type DemoPlanItem = {
  id: string; day: string; time: string; kind: string; title: string;
  location?: string; address?: string; lat?: number; lng?: number;
  info?: string;  // til deltakerne når punktet er avslørt
  note?: string;  // hemmelig, bare arrangører
  reveal: "immediately" | "before" | "never"; revealMin: number;
};

export const ME: Record<Role, string> = { organizer: "kari", participant: "ola" };

const day = 86_400_000;
const iso = (offsetDays: number, hour = 17) => {
  const d = new Date(Date.now() + offsetDays * day);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const dateOnly = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString().slice(0, 10);

function mockWorkouts(): DemoWorkout[] {
  const plan: [string, number, [string, string, number, number][]][] = [
    ["kari", 0, [["Run", "Morgenjogg", 7.2, 42], ["Run", "Langtur", 16.4, 98], ["Hike", "Kolsåstoppen", 8.1, 140], ["Ride", "Sykkel til jobb", 13, 35]]],
    ["ola", 1, [["Run", "Intervaller", 9.5, 50], ["Run", "Rolig tur", 6.3, 38], ["WeightTraining", "Styrke", 0, 45]]],
    ["marte", 2, [["Run", "Langtur", 12.8, 75], ["Swim", "Svømming", 1.5, 40], ["Run", "Tempo", 8, 40]]],
    ["sindre", 3, [["Ride", "Landeveissykkel", 42, 95], ["Ride", "Sykkel til jobb", 14, 36]]],
    ["ida", 4, [["Hike", "Fjelltur", 11, 210], ["Run", "Morgenjogg", 5.5, 32]]],
    ["jonas", 5, [["WeightTraining", "Styrke", 0, 50]]],
  ];
  const out: DemoWorkout[] = [];
  let n = 0;
  for (const [userId, offset, sessions] of plan) {
    for (let week = 0; week < 4; week++) {
      sessions.forEach(([sport, name, km, min], i) => {
        if ((week + i + offset) % 4 === 3) return;
        out.push({
          id: `w${n++}`, userId, sport_type: sport, name, distance_m: Math.round(km * 1000 * (0.9 + ((week + i) % 3) / 10)),
          moving_time_s: min * 60, started_at: iso(-(week * 7 + i * 2 + offset % 2 + 1), 7 + i * 5), source: userId === "sindre" ? "manual" : "strava",
        });
      });
    }
  }
  return out.sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export function initialState(): DemoState {
  return {
    role: "participant",
    clock: null,
    destination: { name: "Lofoten", tagline: "Fjell, hav og rorbuer i fire dager", revealAt: "2027-09-15T18:00:00.000Z", lat: 68.154, lng: 14.203 },
    guesses: [
      { id: "g1", userId: "marte", text: "Svalbard", at: iso(-19, 9) },
      { id: "g2", userId: "jonas", text: "Bergen", at: iso(-18, 20) },
      { id: "g3", userId: "ida", text: "Jotunheimen", at: iso(-15, 12) },
      { id: "g4", userId: "ida", text: "Lofoten", at: iso(-2, 21) },
      { id: "g5", userId: "marte", text: "Senja", at: iso(-2, 22) },
    ],
    trip: { name: "Blåtur 2027", starts_on: "2027-09-16", ends_on: "2027-09-19" },
    people: [
      { id: "kari", name: "Kari Nordmann", role: "organizer" },
      { id: "sindre", name: "Sindre Bakke", role: "organizer" },
      { id: "ola", name: "Ola Hansen", role: "participant" },
      { id: "marte", name: "Marte Lie", role: "participant" },
      { id: "ida", name: "Ida Solberg", role: "participant" },
      { id: "jonas", name: "Jonas Dahl", role: "participant" },
    ],
    hints: [
      { id: "h1", body: "Dere bør tåle å gå oppover i et par timer. Start treningen nå! ⛰️", publish_at: iso(-20, 13) },
      { id: "h2", body: "Det blir kaldt i vannet. Veldig kaldt. 🥶", publish_at: iso(-3, 13) },
      { id: "h3", body: "Dere skal nordover. 🧭", publish_at: iso(60, 12) },
    ],
    plan: [
      { id: "p1", day: "2027-09-16", time: "07:15", kind: "transport", title: "Oppmøte på Gardermoen", location: "Oslo lufthavn", address: "Edvard Munchs veg, 2061 Gardermoen", lat: 60.1939, lng: 11.1004,
        info: "Møt ved innsjekk i avgangshallen. Ta med pass eller førerkort, og pakk for fire dager.", note: "Fly DY 330 kl 08:30. Ikke si destinasjonen!", reveal: "before", revealMin: 1440 },
      { id: "p2", day: "2027-09-16", time: "13:00", kind: "transport", title: "Båt videre", location: "Bodø havn", address: "Hurtigrutekaia, 8006 Bodø", lat: 67.2866, lng: 14.3770,
        info: "Vi tar båten videre herfra. Det er kiosk om bord.", note: "Ekspressbåt til Svolvær. Billetter er kjøpt.", reveal: "before", revealMin: 60 },
      { id: "p3", day: "2027-09-16", time: "19:00", kind: "mat", title: "Velkomstmiddag", location: "Rorbu-restauranten", address: "Henningsvær", lat: 68.1540, lng: 14.2030,
        info: "Bord til 8 er bestilt. Pent, men ikke for pent.", note: "Tre retter, betalt på forhånd.", reveal: "before", revealMin: 120 },
      { id: "p4", day: "2027-09-16", time: "22:00", kind: "drikke", title: "Kveldsøl", location: "Klatrekafeen", address: "Henningsvær", lat: 68.1553, lng: 14.2076,
        info: "Første runde spanderer arrangørene 🍻", reveal: "before", revealMin: 30 },
      { id: "p5", day: "2027-09-17", time: "09:00", kind: "aktivitet", title: "Topptur", location: "Festvågtind, parkering", address: "Henningsvær", lat: 68.1625, lng: 14.2140,
        info: "Ca. 3 timer tur/retur. Ta på gode sko, vindjakke og ta med vann.", note: "541 moh. Alternativ ved dårlig vær: Heia.", reveal: "before", revealMin: 120 },
      { id: "p6", day: "2027-09-17", time: "15:00", kind: "aktivitet", title: "Havkajakk", location: "Lofoten Kajakk", address: "Henningsvær", lat: 68.1516, lng: 14.1985,
        info: "Tørrdrakt får dere utlevert. Ha på ull under.", reveal: "before", revealMin: 120 },
      { id: "p7", day: "2027-09-18", time: "10:00", kind: "aktivitet", title: "Surfekurs", location: "Unstad Arctic Surf", address: "Unstad, 8360 Bøstad", lat: 68.2675, lng: 13.5685,
        info: "Våtdrakt leies på stedet. Ta med badetøy og håndkle.", reveal: "before", revealMin: 120 },
      { id: "p8", day: "2027-09-19", time: "12:00", kind: "transport", title: "Hjemreise", location: "Leknes lufthavn", address: "8370 Leknes", lat: 68.1525, lng: 13.6094,
        info: "Fly hjem kl 13:40.", reveal: "immediately", revealMin: 0 },
    ],
    packing: [
      { id: "k1", item: "Gode joggesko", category: "Klær", revealed: true },
      { id: "k2", item: "Vindtett jakke", category: "Klær", revealed: true },
      { id: "k3", item: "Ullundertøy", category: "Klær", revealed: false },
      { id: "k4", item: "Badetøy", category: "Klær", revealed: false },
      { id: "k5", item: "Hodelykt", category: "Utstyr", revealed: true },
      { id: "k6", item: "Pass eller førerkort", category: "Annet", revealed: true },
    ],
    sidequests: [
      { id: "s1", title: "Kom i form", emoji: "🏃", description: "Tren mot turen. Økter fra Strava løser oppgavene automatisk.", starts_on: dateOnly(-30), ends_on: "2027-09-15", showDistance: true, published: true, weeklyGoalKm: 20 },
      { id: "s2", title: "Turferdigheter", emoji: "🪢", description: "Små ting som er greie å kunne på tur.", starts_on: dateOnly(-30), ends_on: "2027-09-15", showDistance: false, published: true },
    ],
    tasks: [
      { id: "t1", sidequestId: "s1", title: "Løp 10 km på én tur", points: 3, rule: "workout", criteria: { sports: ["Run"], min_km: 10 }, prizeShots: 2 },
      { id: "t2", sidequestId: "s1", title: "Tre økter på én uke", points: 2, rule: "workout", criteria: { count: 3, window: "week" } },
      { id: "t3", sidequestId: "s1", title: "Sykle 100 km til sammen", points: 3, rule: "workout", criteria: { sports: ["Ride"], sum_km: 100 } },
      { id: "t4", sidequestId: "s1", title: "Gå en fjelltur på over 3 timer", points: 3, rule: "workout", criteria: { sports: ["Hike"], min_minutes: 180 } },
      { id: "t5", sidequestId: "s1", title: "Bad ute etter 1. oktober", points: 2, rule: "manual", criteria: {} },
      { id: "t6", sidequestId: "s2", title: "Lær deg å knyte pålestikk", points: 1, rule: "manual", criteria: {} },
      { id: "t7", sidequestId: "s2", title: "Tenn bål med bare én fyrstikk", points: 2, rule: "manual", criteria: {} },
      { id: "t8", sidequestId: "s2", title: "Lær et nytt kortspill", points: 1, rule: "manual", criteria: {} },
      { id: "t9", sidequestId: "s1", title: "Tren tre ganger i uka", points: 1, rule: "recurring", criteria: {}, recurring: { times: 3, per: "week", source: "workout" }, prize: "Flest uker på rad vinner", prizeShots: 3 },
      { id: "t10", sidequestId: "s2", title: "Kald dusj fire ganger i måneden", points: 2, rule: "recurring", criteria: {}, recurring: { times: 4, per: "month", source: "manual" } },
    ],
    manualDone: [
      { taskId: "t5", userId: "marte" }, { taskId: "t6", userId: "kari" }, { taskId: "t6", userId: "ida" },
      { taskId: "t7", userId: "sindre" }, { taskId: "t8", userId: "ola" },
    ],
    workouts: mockWorkouts(),
    logs: [
      { id: "l1", taskId: "t10", userId: "marte", at: iso(-6, 7) }, { id: "l2", taskId: "t10", userId: "marte", at: iso(-4, 7) },
      { id: "l3", taskId: "t10", userId: "ola", at: iso(-2, 7) },
    ],
    awards: [{ id: "a1", taskId: "t1", userId: "marte", at: iso(-5, 20) }],
    shots: [
      { id: "x1", to: "jonas", from: "kari", reason: "Glemte å svare i gruppechatten", at: iso(-8, 21) },
      { id: "x2", to: "ola", from: "marte", reason: "Premie: Marte vant «Løp 10 km»", at: iso(-4, 19) },
      { id: "x3", to: "ida", from: "sindre", reason: "Gjettet Bergen. Igjen.", at: iso(-1, 18), taken: false },
    ],
    notifications: [
      { id: "n1", at: iso(-5, 20), icon: "🏆", text: "Marte vant premien i «Løp 10 km på én tur» og får dele ut 2 straffeshots", by: "kari" },
      { id: "n2", at: iso(-4, 19), icon: "🥃", text: "Marte ga Ola et straffeshot: Premie: Marte vant «Løp 10 km»", by: "marte" },
      { id: "n3", at: iso(-1, 18), icon: "🥃", text: "Sindre ga Ida et straffeshot: Gjettet Bergen. Igjen.", by: "sindre" },
    ],
    seen: {},
  };
}
