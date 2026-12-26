import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger, errorCode } from "./log";

const log = createLogger("test");
const lines = (method: "log" | "warn" | "error") => vi.mocked(console[method]).mock.calls.map(([line]) => JSON.parse(line as string));

beforeEach(() => { for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe("loggeren", () => {
  it("skriver én JSON-linje med nivå, tid, del av appen og felter", () => {
    log.info({ userId: "u1", saved: 3 }, "Ferdig");
    expect(lines("log")).toEqual([{ level: "info", time: expect.stringMatching(/^\d{4}-.*Z$/), component: "test", userId: "u1", saved: 3, msg: "Ferdig" }]);
  });

  it("bruker console-metoden som gir riktig nivå i Vercel", () => {
    log.warn("a");
    log.error("b");
    log.info("c");
    expect([lines("warn"), lines("error"), lines("log")].map((l) => l.map((x) => x.msg))).toEqual([["a"], ["b"], ["c"]]);
  });

  it("tar med årsaken til en feil", () => {
    log.error({ err: new Error("ytre", { cause: new TypeError("indre") }) }, "Feilet");
    expect(lines("error")[0].err).toMatchObject({ type: "Error", message: "ytre", stack: expect.any(String), cause: { type: "TypeError", message: "indre" } });
  });

  it("utelater felter i feil som kan ha persondata eller hemmeligheter", () => {
    log.error({ err: { code: "23505", message: "duplicate key", details: "Key (email)=(ola@eksempel.no)" } }, "Database");
    log.error({ err: Object.assign(new Error("push"), { statusCode: 500, endpoint: "https://push/hemmelig" }) }, "Varsel");
    expect(lines("error").map((l) => l.err)).toMatchObject([{ code: "23505", message: "duplicate key" }, { status: 500 }]);
    expect(JSON.stringify(lines("error"))).not.toMatch(/ola@|hemmelig/);
  });

  it("gjentar ikke det brukeren skrev inn, når Postgres avviser det", () => {
    log.error({ err: new Error('invalid input syntax for type date: "ola@eksempel.no"') }, "Database");
    expect(lines("error")[0].err.message).toBe("invalid input syntax for type date");
    expect(JSON.stringify(lines("error"))).not.toContain("ola@");
  });

  it("slipper bare gjennom feilkoder fra adresser", () => {
    expect(["access_denied", "ola@eksempel.no", "Kode: 4/0Abc", null].map(errorCode)).toEqual(["access_denied", undefined, undefined, undefined]);
  });

  it("sladder tokens hvis et helt objekt logges ved en feil", () => {
    log.info({ access_token: "hemmelig", account: { refresh_token: "hemmelig", user_id: "u1" } }, "Uheldig");
    expect(JSON.stringify(lines("log"))).not.toContain("hemmelig");
    expect(lines("log")[0].account.user_id).toBe("u1");
  });
});
