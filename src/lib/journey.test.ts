import { describe, expect, test } from "vitest";
import { buildJourney, daysBetween, foldedCount, tripPhase } from "./journey";

const trip = { starts_on: "2027-09-16", ends_on: "2027-09-19" };
const now = new Date("2026-12-26T11:00:00Z");
const hint = (id: string, publish_at: string) => ({ id, body: id, publish_at });
const pay = (id: string, due_on: string) => ({ id, title: id, amount_kr: 1500, due_on });
const keys = (xs: { key: string }[]) => xs.map((x) => x.key);

describe("buildJourney", () => {
  test("legger hint, frister, pakking, avreise og hjemreise i rekkefølge", () => {
    const j = buildJourney({ now, trip, hints: [hint("b", "2026-12-23T12:00:00Z"), hint("a", "2026-12-06T12:00:00Z")], installments: [pay("d", "2027-01-15")] });
    expect(keys(j.past)).toEqual(["hint-a", "hint-b"]);
    expect(keys(j.upcoming)).toEqual(["payment-d", "pack", "departure", "home"]);
    expect(j.overdue).toEqual([]);
  });

  test("ubetalt frist som har gått ut hører til i dag, betalt frist er historie", () => {
    const j = buildJourney({ now, trip, hints: [], installments: [pay("x", "2026-12-15"), pay("y", "2026-12-10")], paid: new Set(["y"]) });
    expect(keys(j.overdue)).toEqual(["payment-x"]);
    expect(keys(j.past)).toEqual(["payment-y"]);
  });

  test("frist i dag gjenstår fortsatt", () => {
    const j = buildJourney({ now, trip, hints: [], installments: [pay("x", "2026-12-26")] });
    expect(keys(j.upcoming)[0]).toBe("payment-x");
  });

  test("hint senere i dag er planlagt, hint tidligere i dag har skjedd", () => {
    const j = buildJourney({ now, trip, hints: [hint("senere", "2026-12-26T18:00:00Z"), hint("tidligere", "2026-12-26T08:00:00Z")] });
    expect(keys(j.past)).toEqual(["hint-tidligere"]);
    expect(j.upcoming[0]).toMatchObject({ key: "hint-senere", planned: true });
  });

  test("bruker norsk dato for hint rundt midnatt", () => {
    const j = buildJourney({ now, trip, hints: [hint("a", "2026-12-05T23:30:00Z")] });
    expect(j.past[0].date).toBe("2026-12-06");
  });

  test("oppgaver med dato sorteres inn blant de andre stoppene", () => {
    const task = (id: string, date: string) => ({ id, date, href: "/", title: id, sub: "", done: false, hidden: false });
    const j = buildJourney({ now, trip, hints: [], installments: [pay("d", "2027-01-15")], tasks: [task("ny", "2027-05-05"), task("gammel", "2026-12-20")] });
    expect(keys(j.past)).toEqual(["task-gammel"]);
    expect(keys(j.upcoming)).toEqual(["payment-d", "task-ny", "pack", "departure", "home"]);
  });

  test("etter turen gjenstår ingenting, og pakkingen er borte", () => {
    const j = buildJourney({ now: new Date("2027-09-20T10:00:00Z"), trip, hints: [] });
    expect(keys(j.past)).toEqual(["departure", "home"]);
    expect(j.upcoming).toEqual([]);
  });
});

describe("foldedCount", () => {
  const past = (hints: string[], dues: string[]) =>
    buildJourney({ now, trip, hints: hints.map((d) => hint(d, `${d}T12:00:00Z`)), installments: dues.map((d) => pay(d, d)), paid: new Set(dues) }).past;

  test("bretter ikke sammen når det er få stopp", () => {
    expect(foldedCount(past(["2026-12-01", "2026-12-02"], []))).toBe(0);
  });
  test("viser de tre siste", () => {
    expect(foldedCount(past(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"], []))).toBe(2);
  });
  test("det nyeste hintet er synlig selv om tre frister kom etter", () => {
    expect(foldedCount(past(["2026-12-01", "2026-12-02"], ["2026-12-10", "2026-12-11", "2026-12-12"]))).toBe(1);
  });
});

test("tripPhase regner første og siste turdag som underveis", () => {
  expect(["2027-09-15", "2027-09-16", "2027-09-19", "2027-09-20"].map((d) => tripPhase(trip, d))).toEqual(["before", "ongoing", "ongoing", "over"]);
});

test("daysBetween teller kalenderdager", () => {
  expect(daysBetween("2026-12-26", "2027-09-16")).toBe(264);
});
