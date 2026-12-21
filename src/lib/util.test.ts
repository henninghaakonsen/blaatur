import { describe, expect, it } from "vitest";
import { osloToUtc, safeNext } from "./util";

describe("safeNext (redirect etter innlogging)", () => {
  it.each(["/tur/123", "/profil?strava=koblet", "/a?b=//c"])("slipper gjennom relativ sti %s", (p) => {
    expect(safeNext(p)).toBe(p);
  });

  it.each([
    ["mangler", null],
    ["absolutt URL", "https://evil.com"],
    ["protokoll-relativ", "//evil.com"],
    ["omvendt skråstrek", "/\\evil.com"],
    ["tab-tegn", "/\tevil.com"],
    ["linjeskift", "/\nevil.com"],
    ["uten skråstrek", "evil.com"],
  ])("sender til / når next er %s", (_navn, p) => {
    expect(safeNext(p)).toBe("/");
  });
});

describe("osloToUtc", () => {
  it("tolker vintertid som UTC+1", () => {
    expect(osloToUtc("2027-01-15T18:00").toISOString()).toBe("2027-01-15T17:00:00.000Z");
  });
  it("tolker sommertid som UTC+2", () => {
    expect(osloToUtc("2027-07-15T18:00").toISOString()).toBe("2027-07-15T16:00:00.000Z");
  });
});
