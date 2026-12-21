import { describe, expect, it } from "vitest";
import { isActive, sidequestEnd, usesWorkouts } from "./sidequests";

describe("sidequestEnd", () => {
  it("bruker egen sluttdato når den finnes", () => {
    expect(sidequestEnd({ ends_on: "2027-06-01" }, "2027-09-16")).toBe("2027-06-01");
  });
  it("varer ellers til dagen før turen", () => {
    expect(sidequestEnd({ ends_on: null }, "2027-09-16")).toBe("2027-09-15");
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
    expect(usesWorkouts({ show_distance_board: false }, [{ rule: "manual" }, { rule: "workout" }])).toBe(true);
  });
  it("er usann for en sidequest med bare avkrysningsoppgaver", () => {
    expect(usesWorkouts({ show_distance_board: false }, [{ rule: "manual" }])).toBe(false);
  });
  it("beholder treningsdelen for gamle sidequests med flagget", () => {
    expect(usesWorkouts({ show_distance_board: true }, [])).toBe(true);
  });
});
