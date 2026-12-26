import { describe, expect, it } from "vitest";
import type { SimpleWorkout } from "./task-rules";
import { isoWeekNumber, mondayOf, summarizeTasks, weeklyProgress, weeksHistoryStart } from "./weekly-progress";

const økt = (started_at: string, min: number, km = 0, sport_type = "Run"): SimpleWorkout =>
  ({ sport_type, distance_m: km * 1000, moving_time_s: min * 60, started_at });
const ukemål = { sum_minutes: 150, window: "week" as const, repeat: true };

describe("mondayOf og isoWeekNumber", () => {
  it("finner mandagen i uka, også på en søndag og over nyttår", () => {
    expect(mondayOf("2026-12-21")).toBe("2026-12-21");
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });
  it("gir ISO-ukenummer rundt nyttår", () => {
    expect(isoWeekNumber("2026-12-28")).toBe(53);
    expect(isoWeekNumber("2027-01-04")).toBe(1);
  });
});

describe("weeklyProgress", () => {
  const from = "2026-12-01", to = "2027-09-15", today = "2026-12-26";

  it("viser framgangen denne uka og hvilke uker som er klart", () => {
    const p = weeklyProgress(ukemål, [økt("2026-12-08T12:00:00Z", 160), økt("2026-12-22T12:00:00Z", 95)], from, to, today);
    expect(p.weeks.map((w) => [w.number, w.met])).toEqual([[49, false], [50, true], [51, false], [52, false]]);
    expect(p.current).toEqual({ met: false, share: 95 / 150, goals: [{ value: 95, target: 150, unit: "min" }], daysLeft: 1 });
  });

  it("starter på null når en ny uke begynner", () => {
    const p = weeklyProgress(ukemål, [økt("2026-12-22T12:00:00Z", 200)], from, to, "2026-12-28");
    expect(p.current).toMatchObject({ met: false, share: 0, daysLeft: 6 });
    expect(p.weeks.at(-2)?.met).toBe(true);
  });

  it("legger økter til uka de hører til i norsk tid", () => {
    // Søndag 23:30 UTC er mandag 00:30 i Norge.
    const p = weeklyProgress(ukemål, [økt("2026-12-20T23:30:00Z", 150)], from, to, today);
    expect(p.current?.met).toBe(true);
    expect(p.weeks.at(-2)?.met).toBe(false);
  });

  it("viser høyst seks uker", () => {
    const p = weeklyProgress(ukemål, [], "2026-09-01", to, today);
    expect(p.weeks).toHaveLength(6);
    expect(p.weeks[0].monday).toBe(weeksHistoryStart(today));
  });

  it("teller bare økter i sidequestens periode og med riktig aktivitet", () => {
    const c = { ...ukemål, sports: ["Run"] };
    const p = weeklyProgress(c, [økt("2026-12-22T12:00:00Z", 100), økt("2026-12-24T12:00:00Z", 60), økt("2026-12-25T12:00:00Z", 90, 0, "Ride")], "2026-12-23", to, today);
    expect(p.current?.goals[0].value).toBe(60);
  });

  it("teller økter når målet er et antall, og krever at alle mål er nådd", () => {
    const c = { count: 3, sum_km: 20, window: "week" as const, repeat: true };
    const p = weeklyProgress(c, [økt("2026-12-21T12:00:00Z", 60, 15), økt("2026-12-22T12:00:00Z", 60, 15)], from, to, today);
    expect(p.current).toMatchObject({ met: false, share: 2 / 3, goals: [{ value: 30, target: 20, unit: "km" }, { value: 2, target: 3, unit: "økter" }] });
  });

  it("har én økt som mål når ingenting annet er satt", () => {
    const p = weeklyProgress({ window: "week", repeat: true }, [], from, to, today);
    expect(p.current?.goals).toEqual([{ value: 0, target: 1, unit: "økter" }]);
  });

  it("teller dager til sidequesten slutter når den slutter midt i uka", () => {
    expect(weeklyProgress(ukemål, [], from, "2026-12-26", today).current?.daysLeft).toBe(0);
  });

  it("har ingen gjeldende uke før start og etter slutt", () => {
    expect(weeklyProgress(ukemål, [], "2027-01-01", to, today)).toEqual({ weeks: [], current: null });
    const etter = weeklyProgress(ukemål, [], from, "2026-12-20", today);
    expect(etter.current).toBeNull();
    expect(etter.weeks.at(-1)?.number).toBe(51);
  });
});

describe("summarizeTasks", () => {
  const tasks = [
    { id: "uke", points: 2, criteria: ukemål }, { id: "a", points: 3, criteria: {} }, { id: "b", points: 5, criteria: {} },
  ];
  it("holder ukesmål utenfor antallet, men teller poeng for hver uke", () => {
    const done = [{ task_id: "uke", periods: 4 }, { task_id: "a", periods: 1 }, { task_id: "annen tur", periods: 1 }];
    expect(summarizeTasks(tasks, done)).toEqual({ total: 2, done: 1, weeks: 4, points: 11, text: "1 av 2 oppgaver · 4 uker klart" });
  });
  it("viser bare uker når alle oppgavene er ukesmål", () => {
    expect(summarizeTasks(tasks.slice(0, 1), []).text).toBe("0 uker klart");
    expect(summarizeTasks(tasks.slice(0, 1), [{ task_id: "uke", periods: 1 }]).text).toBe("1 uke klart");
  });
  it("nevner ikke uker når det ikke finnes ukesmål", () => {
    expect(summarizeTasks(tasks.slice(1), []).text).toBe("0 av 2 oppgaver");
    expect(summarizeTasks([], []).text).toBe("0 av 0 oppgaver");
  });
});
