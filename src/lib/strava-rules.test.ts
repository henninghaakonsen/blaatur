import { describe, expect, it } from "vitest";
import { historyStart, isDeauthorization, isRevokedRefreshToken, parseStravaEvent, pausedUntil } from "./strava-rules";

const err = (resource: string, field: string) => JSON.stringify({ message: "Bad Request", errors: [{ resource, field, code: "invalid" }] });

describe("isRevokedRefreshToken", () => {
  it.each([[400, err("RefreshToken", "refresh_token")], [401, err("RefreshToken", "refresh_token")], [400, '{"error":"invalid_grant"}']])(
    "ser at refresh tokenet er avvist (%s)", (status, body) => expect(isRevokedRefreshToken(status, body)).toBe(true));

  it.each([
    ["feil client secret", 401, err("Application", "client_secret")],
    ["feil client id", 400, err("Application", "client_id")],
    ["serverfeil", 500, err("RefreshToken", "refresh_token")],
    ["svar som ikke er JSON", 400, "<html>"],
    ["JSON null", 400, "null"],
  ])("tolker ikke %s som avkobling", (_, status, body) => expect(isRevokedRefreshToken(status, body)).toBe(false));
});

describe("pausedUntil", () => {
  const now = Date.UTC(2027, 0, 5, 12, 7);
  const h = (limit: string, usage: string, name = "X-RateLimit") => new Headers({ [`${name}-Limit`]: limit, [`${name}-Usage`]: usage });

  it("lar kall gå når det er kvote igjen", () => expect(pausedUntil(200, h("400,4000", "10,100"), now)).toBeNull());
  it("venter til neste kvarter når 15-minutterskvoten er brukt", () =>
    expect(pausedUntil(200, h("400,4000", "400,900"), now)).toBe(Date.UTC(2027, 0, 5, 12, 15)));
  it("venter til midnatt UTC når døgnkvoten for lesing er brukt", () =>
    expect(pausedUntil(429, h("200,2000", "5,2000", "X-ReadRateLimit"), now)).toBe(Date.UTC(2027, 0, 6)));
  it("venter til neste kvarter ved 429 uten kvoteinfo", () =>
    expect(pausedUntil(429, new Headers(), now)).toBe(Date.UTC(2027, 0, 5, 12, 15)));
});

describe("historyStart", () => {
  const now = Date.UTC(2026, 11, 26, 6);
  const thirtyDaysAgo = new Date(now - 30 * 86_400_000);

  it("går aldri fram i tid når sidequesten ikke har startet", () =>
    expect(historyStart(["2027-01-04", "2027-03-01"], now)).toEqual(thirtyDaysAgo));
  it("går tilbake til den tidligste sidequesten", () =>
    expect(historyStart(["2027-01-04", "2026-09-01"], now)).toEqual(new Date("2026-09-01")));
  it("bruker 30 dager uten sidequests", () => expect(historyStart([], now)).toEqual(thirtyDaysAgo));
});

describe("parseStravaEvent", () => {
  const event = { object_type: "athlete", object_id: 7, aspect_type: "update", owner_id: 7, subscription_id: 1, updates: { authorized: "false" } };

  it("kjenner igjen avkobling", () => expect(isDeauthorization(parseStravaEvent(event)!)).toBe(true));
  it("tolker ikke en aktivitetsendring som avkobling", () =>
    expect(isDeauthorization(parseStravaEvent({ ...event, object_type: "activity" })!)).toBe(false));
  it.each([null, "x", {}, { ...event, owner_id: "7" }, { ...event, object_id: -1 }, { ...event, aspect_type: "drop" }])(
    "avviser ugyldig innhold %#", (body) => expect(parseStravaEvent(body)).toBeNull());
});
