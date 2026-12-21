import { describe, expect, it } from "vitest";
import { criteriaMet, criteriaPeriods, describeCriteria, type SimpleWorkout } from "./task-rules";

const run = (date: string, km: number, min = 60, sport = "Run"): SimpleWorkout =>
  ({ sport_type: sport, distance_m: km * 1000, moving_time_s: min * 60, started_at: `${date}T12:00:00Z` });

describe("criteriaMet (oppgaver som løses av økter)", () => {
  const from = "2027-03-01", to = "2027-03-31";

  it("krever minst så mange km på én økt", () => {
    expect(criteriaMet({ min_km: 10 }, [run("2027-03-05", 9.9)], from, to)).toBe(false);
    expect(criteriaMet({ min_km: 10 }, [run("2027-03-05", 10)], from, to)).toBe(true);
  });

  it("teller bare valgt aktivitet", () => {
    expect(criteriaMet({ sports: ["Ride"], min_km: 5 }, [run("2027-03-05", 20)], from, to)).toBe(false);
  });

  it("teller bare økter innenfor perioden", () => {
    expect(criteriaMet({ min_km: 5 }, [run("2027-02-28", 20), run("2027-04-01", 20)], from, to)).toBe(false);
  });

  it("antall økter innenfor én uke", () => {
    const spredt = [run("2027-03-01", 5), run("2027-03-09", 5), run("2027-03-17", 5)];
    const sammeUke = [run("2027-03-08", 5), run("2027-03-10", 5), run("2027-03-12", 5)];
    expect(criteriaMet({ count: 3, window: "week" }, spredt, from, to)).toBe(false);
    expect(criteriaMet({ count: 3, window: "week" }, sammeUke, from, to)).toBe(true);
  });

  it("minutter til sammen, der alle aktiviteter teller likt", () => {
    const økter = [run("2027-03-02", 5, 100), run("2027-03-10", 0, 150, "Yoga")];
    expect(criteriaMet({ sum_minutes: 300 }, økter, from, to)).toBe(false);
    expect(criteriaMet({ sum_minutes: 300 }, [...økter, run("2027-03-20", 20, 50, "Ride")], from, to)).toBe(true);
  });

  it("teller hvor mange uker (mandag–søndag) minuttmålet er nådd", () => {
    const c = { sum_minutes: 150, window: "week" as const, repeat: true };
    const økter = [
      run("2027-03-01", 5, 90), run("2027-03-07", 0, 60, "Yoga"), // uke 1: 150 min
      run("2027-03-08", 5, 100),                                   // uke 2: 100 min
      run("2027-03-15", 5, 80), run("2027-03-16", 30, 80, "Ride"), // uke 3: 160 min
    ];
    expect(criteriaPeriods(c, økter, from, to)).toBe(2);
    expect(criteriaMet(c, økter.slice(2, 3), from, to)).toBe(false);
  });

  it("km til sammen", () => {
    expect(criteriaMet({ sum_km: 20 }, [run("2027-03-02", 8), run("2027-03-20", 11)], from, to)).toBe(false);
    expect(criteriaMet({ sum_km: 20 }, [run("2027-03-02", 8), run("2027-03-20", 12)], from, to)).toBe(true);
  });
});

describe("describeCriteria", () => {
  it("beskriver krav på norsk", () => {
    expect(describeCriteria({ sports: ["Run"], min_km: 10 })).toBe("én økt med løping på minst 10 km");
    expect(describeCriteria({ count: 3, window: "week" })).toBe("3 økter i løpet av én uke");
    expect(describeCriteria({ sum_minutes: 300 })).toBe("300 minutter trening til sammen");
    expect(describeCriteria({ sum_minutes: 150, window: "week", repeat: true }))
      .toBe("150 minutter trening til sammen hver uke, med poeng for hver uke du klarer det");
    expect(describeCriteria({ sum_km: 50, sum_minutes: 300, sports: ["Run"] })).toBe("50 km og 300 minutter løping til sammen");
  });
});
