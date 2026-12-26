import { describe, expect, test } from "vitest";
import { splitTasks, type GroupSummary, type SingleTask } from "./ongoing";
import type { SimpleWorkout } from "./task-rules";

const today = "2026-12-26";
const ukesmål = { sum_minutes: 150, window: "week" as const, repeat: true };
const økt = (date: string, min: number): SimpleWorkout => ({ sport_type: "Run", distance_m: 0, moving_time_s: min * 60, started_at: `${date}T12:00:00Z` });
const gruppe = (over: Partial<GroupSummary> = {}): GroupSummary => ({
  id: "g", title: "Blåtur-timer", emoji: "🤠", published: true, starts_on: "2026-12-01", ends_on: "2027-09-16",
  sidequest_tasks: [{ id: "uke", points: 1, criteria: ukesmål }], ...over,
});
const enkel = (id: string, over: Partial<SingleTask> = {}): SingleTask => ({ id, title: id, points: 3, criteria: {}, starts_on: "2026-12-01", ends_on: null, ...over });
const split = (over: Partial<Parameters<typeof splitTasks>[0]>) =>
  splitTasks({ base: "/o", groups: [], single: [], completions: [], workouts: [], today, tripStartsOn: "2027-09-16", ...over });

describe("det som pågår", () => {
  test("ukesmål viser uka nå, og én strek for hver uke i perioden", () => {
    const { ongoing: [item], stops } = split({ groups: [gruppe()], workouts: [økt("2026-12-08", 160), økt("2026-12-22", 95)], completions: [{ task_id: "uke", periods: 1 }] });
    expect(item).toMatchObject({ line: "95 av 150 min denne uka", share: 95 / 150, until: "til 16. sep.", summary: "1 uke klart", href: "/o/g" });
    expect(item.weeks?.current).toBe(4);
    expect(item.weeks?.marks).toHaveLength(42);
    expect(item.weeks?.marks.slice(0, 6).map((m) => m.status)).toEqual(["missed", "met", "missed", "now", "ahead", "ahead"]);
    expect(item.weeks?.marks.filter((m) => m.startsMonth)).toHaveLength(9);
    expect(stops).toEqual([]);
  });

  test("sier fra når uka er klart, og husker uker langt tilbake", () => {
    const { ongoing: [item] } = split({ groups: [gruppe()], today: "2027-05-22", workouts: [økt("2026-12-01", 150), økt("2027-05-18", 165)] });
    expect(item).toMatchObject({ line: "Klart denne uka!", share: 1 });
    expect(item.weeks?.marks[0].status).toBe("met");
    expect(item.weeks?.marks[24]).toMatchObject({ status: "met", isNow: true });
  });

  test("med flere ukesmål er uka klart først når alle er nådd", () => {
    const tasks = [{ id: "a", points: 1, criteria: ukesmål }, { id: "b", points: 1, criteria: { count: 2, window: "week" as const, repeat: true } }];
    const { ongoing: [item] } = split({ groups: [gruppe({ sidequest_tasks: tasks })], workouts: [økt("2026-12-22", 150)] });
    expect(item).toMatchObject({ line: "1 av 2 ukesmål denne uka", share: 0.75 });
    expect(item.weeks?.marks[3].status).toBe("now");
  });

  test("gruppe uten ukesmål viser oppgaver som er gjort, uten uker", () => {
    const tasks = [{ id: "a", points: 1, criteria: {} }, { id: "b", points: 1, criteria: {} }];
    const { ongoing: [item] } = split({ groups: [gruppe({ sidequest_tasks: tasks })], completions: [{ task_id: "a", periods: 1 }] });
    expect(item).toMatchObject({ line: "1 av 2 oppgaver", share: 0.5, weeks: null });
  });

  test("perioder på over et år vises uten uker", () => {
    expect(split({ groups: [gruppe({ starts_on: "2026-01-01" })] }).ongoing[0].weeks).toBeNull();
  });

  test("enkeltoppgaver uten frist samles i én rad, mens ukesmål får sin egen", () => {
    const { ongoing } = split({ single: [enkel("a"), enkel("uke", { criteria: ukesmål }), enkel("b")], completions: [{ task_id: "a", periods: 1 }] });
    expect(ongoing.map((o) => [o.title, o.line])).toEqual([["uke", "0 av 150 min denne uka"], ["Enkeltoppgaver", "1 av 2 oppgaver"]]);
  });
});

describe("punkter på tidslinjen", () => {
  test("enkeltoppgave med egen frist står på fristen", () => {
    const single = [enkel("igjen", { ends_on: "2027-05-05" }), enkel("gjort", { ends_on: "2027-05-06" }), enkel("glemt", { ends_on: "2026-12-20" })];
    const { ongoing, stops } = split({ single, completions: [{ task_id: "gjort", periods: 1 }] });
    expect(ongoing).toEqual([]);
    expect(stops.map((s) => [s.date, s.sub, s.done])).toEqual([
      ["2027-05-05", "Frist 5. mai · 3 poeng", false], ["2027-05-06", "Klart · 3 poeng", true], ["2026-12-20", "Fristen var 20. des. · 3 poeng", false],
    ]);
  });

  test("det som ikke har startet står på startdatoen, det som er over på sluttdatoen", () => {
    const { ongoing, stops } = split({ groups: [gruppe({ id: "ny", starts_on: "2027-02-01", published: false }), gruppe({ id: "over", ends_on: "2026-12-20" })], single: [enkel("a", { starts_on: "2027-03-01" })] });
    expect(ongoing).toEqual([]);
    expect(stops.map((s) => [s.id, s.date, s.hidden])).toEqual([["ny", "2027-02-01", true], ["over", "2026-12-20", false], ["a", "2027-03-01", false]]);
  });

  test("oppgave med frist sier fra når den ikke har startet", () => {
    expect(split({ single: [enkel("a", { starts_on: "2027-03-01", ends_on: "2027-05-05" })] }).stops[0].sub).toBe("Starter 1. mars, frist 5. mai · 3 poeng");
  });

  test("oppgaver uten frist blir ett punkt når de er over, og ett per startdato før de starter", () => {
    const single = [enkel("a"), enkel("b", { starts_on: "2027-02-01" }), enkel("c", { starts_on: "2027-02-01" })];
    const over = split({ single, today: "2027-09-16", completions: [{ task_id: "a", periods: 1 }] });
    expect(over.stops.map((s) => [s.date, s.title, s.sub])).toEqual([["2027-09-15", "🚩 Oppgaver", "Avsluttet · 1 av 3 oppgaver"]]);
    const før = split({ single });
    expect(før.ongoing.map((o) => o.line)).toEqual(["0 av 1 oppgaver"]);
    expect(før.stops.map((s) => [s.date, s.title])).toEqual([["2027-02-01", "🚩 Oppgaver"]]);
  });
});
