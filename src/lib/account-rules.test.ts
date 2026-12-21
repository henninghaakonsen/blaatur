import { describe, expect, it } from "vitest";
import { confirmed, deletionBlockers, soloTrips, type Membership } from "./account-rules";

const m = (trip_id: string, role: Membership["role"], organizers: number, members: number): Membership =>
  ({ trip_id, trip_name: trip_id, role, organizers, members });

describe("sletting av konto", () => {
  it("stopper når brukeren er eneste arrangør og andre er med", () => {
    expect(deletionBlockers([m("a", "organizer", 1, 5)]).map((x) => x.trip_id)).toEqual(["a"]);
  });

  it("stopper ikke når det finnes en annen arrangør, når brukeren er deltaker, eller når brukeren er alene", () => {
    expect(deletionBlockers([m("a", "organizer", 2, 5), m("b", "participant", 1, 5), m("c", "organizer", 1, 1)])).toEqual([]);
  });

  it("sletter turer der brukeren er alene", () => {
    expect(soloTrips([m("a", "organizer", 1, 1), m("b", "participant", 1, 4)])).toEqual(["a"]);
  });

  it("krever at brukeren skriver SLETT", () => {
    expect(confirmed("slett ")).toBe(true);
    expect(confirmed("ja")).toBe(false);
    expect(confirmed(null)).toBe(false);
  });
});
