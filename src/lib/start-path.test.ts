import { describe, expect, it } from "vitest";
import { startPath } from "./start-path";

const trip = (id: string, starts_on: string, ends_on: string) => ({ id, starts_on, ends_on });
const past = trip("fjor", "2026-09-17", "2026-09-20");
const next = trip("neste", "2027-09-16", "2027-09-19");
const later = trip("senere", "2028-09-14", "2028-09-17");

describe("hvor appen åpnes", () => {
  it("åpner turen som kommer først", () => {
    expect(startPath([later, past, next], "2026-12-26")).toBe("/tur/neste");
  });

  it("holder seg på turen til og med siste dag", () => {
    expect(startPath([next, later], "2027-09-19")).toBe("/tur/neste");
    expect(startPath([next, later], "2027-09-20")).toBe("/tur/senere");
  });

  it("åpner listen når ingen tur kommer", () => {
    expect(startPath([past], "2026-12-26")).toBe("/");
    expect(startPath([], "2026-12-26")).toBe("/");
  });
});
