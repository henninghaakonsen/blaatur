import { describe, expect, it } from "vitest";
import { friendlyDbError } from "./db-errors";

describe("friendlyDbError", () => {
  it("viser meldinger vi selv kaster i databasen", () => {
    expect(friendlyDbError({ code: "P0001", message: "Noen har allerede betalt denne." })).toBe("Noen har allerede betalt denne.");
  });
  it("gir datomeldingen bare for turer", () => {
    expect(friendlyDbError({ code: "23514", message: 'new row for relation "trips" violates check constraint "trips_check"' })).toMatch(/Sluttdatoen/);
    expect(friendlyDbError({ code: "23514", message: 'new row for relation "budget_items" violates check constraint' })).not.toMatch(/Sluttdatoen/);
  });
  it("skjuler ukjente databasefeil", () => {
    expect(friendlyDbError({ code: "XX000", message: "intern detalj" })).not.toMatch(/intern/);
  });
});
