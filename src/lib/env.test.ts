import { describe, expect, it } from "vitest";
import { missingEnv, STRAVA_ENV } from "./env";

describe("missingEnv", () => {
  it("finner Strava-variabler som mangler eller er tomme", () => {
    expect(missingEnv(STRAVA_ENV, { STRAVA_CLIENT_SECRET: "  " })).toEqual(["STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET"]);
  });

  it("er tom når alt er satt", () => {
    expect(missingEnv(STRAVA_ENV, { STRAVA_CLIENT_ID: "123", STRAVA_CLIENT_SECRET: "s" })).toEqual([]);
  });
});
