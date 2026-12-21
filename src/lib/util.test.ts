import { describe, expect, it } from "vitest";
import { osloToUtc, pickNext, safeNext } from "./util";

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

describe("pickNext (invitasjonen huskes gjennom innloggingen)", () => {
  it("bruker cookien når Supabase sendte brukeren tilbake uten ?next=", () => {
    expect(pickNext(null, encodeURIComponent("/bli-med/abc123"))).toBe("/bli-med/abc123");
  });

  it("foretrekker ?next= når den finnes", () => {
    expect(pickNext("/tur/1", "/bli-med/abc123")).toBe("/tur/1");
  });

  it("avviser farlige mål også fra cookien", () => {
    expect(pickNext(null, encodeURIComponent("//evil.com"))).toBe("/");
    expect(pickNext(null, "%E0%A4%A")).toBe("/");
    expect(pickNext(null, null)).toBe("/");
  });
});
