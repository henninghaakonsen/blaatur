import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loggedFetch } from "./logged-fetch";

const URL_ = "https://x.supabase.co";
const reply = (init: ResponseInit) => vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", init)));
const line = (method: "log" | "warn" | "error") => JSON.parse(vi.mocked(console[method]).mock.calls[0][0] as string);

beforeEach(() => { for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("loggedFetch", () => {
  it("logger tabell, tid og antall rader, men ikke filtrene", async () => {
    reply({ headers: { "content-range": "0-4/*" } });
    const res = await loggedFetch("user")(`${URL_}/rest/v1/trips?name=eq.hemmelig`);
    expect(await res.text()).toBe("[]");
    expect(line("log")).toMatchObject({ component: "db", msg: "Data hentet", target: "trips", method: "GET", as: "user", status: 200, rows: 5, durationMs: expect.any(Number) });
    expect(JSON.stringify(line("log"))).not.toContain("hemmelig");
  });

  it.each([
    ["POST", "/rest/v1/hints", "Data endret", "hints"],
    ["POST", "/rest/v1/rpc/join_trip", "Databasefunksjon kjørt", "join_trip"],
    ["POST", "/storage/v1/object/task-photos/tur/oppgave/bruker/bilde.jpg", "Fillageret svarte", "storage"],
    ["GET", "/auth/v1/user", "Supabase Auth svarte", "/auth/v1/user"],
  ])("beskriver %s %s", async (method, path, msg, target) => {
    reply({ headers: { "content-range": "*/*" } });
    await loggedFetch("system")(`${URL_}${path}`, { method, body: method === "POST" ? "{}" : undefined });
    expect(line("log")).toMatchObject({ msg, target, as: "system" });
    expect(line("log").rows).toBe(method === "GET" ? 0 : undefined); // «0 rader» etter en lagring ville sett ut som en feil
  });

  it("varsler om feilsvar og kaster nettverksfeil videre", async () => {
    reply({ status: 403 });
    expect((await loggedFetch("user")(`${URL_}/rest/v1/trips`)).status).toBe(403);
    expect(line("warn")).toMatchObject({ target: "trips", status: 403 });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(loggedFetch("user")(`${URL_}/rest/v1/trips`)).rejects.toThrow("fetch failed");
    expect(line("error").err.message).toBe("fetch failed");
  });
});
