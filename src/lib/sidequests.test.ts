import { describe, expect, it } from "vitest";
import { boardTotal, checkSidequestDates, isActive, sidequestEnd, sortBoard, usesWorkouts } from "./sidequests";

describe("sidequestEnd", () => {
  it("bruker egen sluttdato når den finnes", () => {
    expect(sidequestEnd({ ends_on: "2027-06-01" }, "2027-09-16")).toBe("2027-06-01");
  });
  it("varer ellers til dagen før turen", () => {
    expect(sidequestEnd({ ends_on: null }, "2027-09-16")).toBe("2027-09-15");
  });
});

describe("checkSidequestDates (endre start og slutt)", () => {
  const trip = "2027-09-16";
  it("godtar en periode, også på én dag", () => {
    expect(checkSidequestDates("2026-12-25", "2027-06-01", trip)).toBeNull();
    expect(checkSidequestDates("2026-12-25", "2026-12-25", trip)).toBeNull();
  });
  it("godtar tom sluttdato når den starter før turen", () => {
    expect(checkSidequestDates("2027-09-15", null, trip)).toBeNull();
    expect(checkSidequestDates("2027-09-16", null, trip)).toMatch(/før turen/);
  });
  it("avviser slutt før start", () => {
    expect(checkSidequestDates("2027-02-01", "2027-01-31", trip)).toMatch(/Sluttdatoen/);
  });
  it("avviser manglende og ugyldige datoer", () => {
    expect(checkSidequestDates(null, null, trip)).toMatch(/startdato/);
    expect(checkSidequestDates("2027-02-31", null, trip)).toMatch(/startdato/);
    expect(checkSidequestDates("2027-02-01", "tull", trip)).toMatch(/sluttdato/);
  });
});

describe("isActive", () => {
  const sq = { starts_on: "2027-01-01", ends_on: null };
  it("er aktiv mellom start og dagen før turen", () => {
    expect(isActive(sq, "2027-09-16", "2027-09-15")).toBe(true);
    expect(isActive(sq, "2027-09-16", "2027-09-16")).toBe(false);
    expect(isActive(sq, "2027-09-16", "2026-12-31")).toBe(false);
  });
});

describe("usesWorkouts (trening er en oppgavetype)", () => {
  it("er sann når minst én oppgave løses av økter", () => {
    expect(usesWorkouts([{ rule: "manual" }, { rule: "workout" }])).toBe(true);
  });
  it("er usann for en sidequest med bare avkrysningsoppgaver", () => {
    expect(usesWorkouts([{ rule: "manual" }])).toBe(false);
  });
  it("er usann for en sidequest uten oppgaver", () => {
    expect(usesWorkouts([])).toBe(false);
  });
});

describe("topplista i km eller minutter", () => {
  const rows = [
    { name: "Kari", distance_m: 30000, moving_time_s: 7200 },
    { name: "Ola", distance_m: "5000", moving_time_s: "14400" },
  ];

  it("rangerer på aktive minutter uavhengig av distanse", () => {
    expect(sortBoard(rows, "minutter").map((r) => r.name)).toEqual(["Ola", "Kari"]);
    expect(sortBoard(rows, "km").map((r) => r.name)).toEqual(["Kari", "Ola"]);
  });

  it("summerer for hele gjengen uten å endre lista", () => {
    expect(boardTotal(rows, "minutter")).toBe(21600);
    expect(boardTotal(rows, "km")).toBe(35000);
    expect(rows[0].name).toBe("Kari");
  });
});
