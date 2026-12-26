import { describe, expect, it } from "vitest";
import { PREVIEW_HEADER, previewedTrip, previewHeaders } from "./preview";

const TRIP = "0b0e4a52-7a52-4c39-9d0c-3a1f0c1f7f11";

describe("deltakervisning", () => {
  it("sender turen til databasen når visningen er på", () => {
    expect(previewHeaders(previewedTrip(TRIP))).toEqual({ [PREVIEW_HEADER]: TRIP });
  });

  it("er av uten informasjonskapsel", () => {
    expect(previewedTrip(undefined)).toBeNull();
    expect(previewHeaders(null)).toEqual({});
  });

  it("ignorerer verdier som ikke er en tur-id, så ingenting annet havner i et HTTP-hode", () => {
    for (const value of ["", "1", `${TRIP}\r\nx-evil: 1`, TRIP.slice(1)]) expect(previewedTrip(value)).toBeNull();
  });

  it("bruker små bokstaver, slik databasen skriver id-er", () => {
    expect(previewedTrip(TRIP.toUpperCase())).toBe(TRIP);
  });
});
