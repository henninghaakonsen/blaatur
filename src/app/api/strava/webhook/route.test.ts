import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeAdmin, type Tables } from "@/test/fake-admin";

const mocks = vi.hoisted(() => ({
  jobs: [] as (() => Promise<unknown>)[],
  confirmDeauthorization: vi.fn(), removeActivity: vi.fn(), syncActivity: vi.fn(),
}));
const tables: Tables = { strava_accounts: [{ user_id: "meg", athlete_id: 77 }] };
vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (job: () => Promise<unknown>) => mocks.jobs.push(job) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => fakeAdmin(tables) }));
vi.mock("@/lib/push", () => ({ sendPushToTrip: vi.fn() }));
vi.mock("@/lib/strava", () => ({ confirmDeauthorization: mocks.confirmDeauthorization, removeActivity: mocks.removeActivity, syncActivity: mocks.syncActivity }));

import { GET, POST } from "./route";

const URL_ = "https://test.no/api/strava/webhook";
const base = { object_type: "activity", object_id: 5, aspect_type: "create", owner_id: 77, subscription_id: 9, updates: {} };

async function send(body: unknown) {
  const res = await POST(new NextRequest(URL_, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  await Promise.all(mocks.jobs.splice(0).map((job) => job()));
  return res.status;
}

const messages = (method: "log" | "warn" | "error") => vi.mocked(console[method]).mock.calls.map(([line]) => JSON.parse(line as string).msg);

beforeEach(() => {
  vi.stubEnv("STRAVA_SUBSCRIPTION_ID", "9");
  for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("Strava-webhooken", () => {
  it.each(["create", "update"])("henter aktiviteten ved %s", async (aspect_type) => {
    expect(await send({ ...base, aspect_type })).toBe(200);
    expect(mocks.syncActivity).toHaveBeenCalledWith("meg", 77, 5);
  });

  it("fjerner aktiviteten ved delete", async () => {
    await send({ ...base, aspect_type: "delete" });
    expect(mocks.removeActivity).toHaveBeenCalledWith("meg", 77, 5, true);
    expect(mocks.syncActivity).not.toHaveBeenCalled();
  });

  it("stoler ikke blindt på delete uten kjent abonnement", async () => {
    vi.stubEnv("STRAVA_SUBSCRIPTION_ID", "");
    await send({ ...base, aspect_type: "delete" });
    expect(mocks.removeActivity).toHaveBeenCalledWith("meg", 77, 5, false);
  });

  it("behandler avkobling (authorized = false)", async () => {
    await send({ ...base, object_type: "athlete", object_id: 77, aspect_type: "update", updates: { authorized: "false" } });
    expect(mocks.confirmDeauthorization).toHaveBeenCalledWith("meg");
  });

  it("ignorerer andre abonnementer og ukjente utøvere", async () => {
    expect(await send({ ...base, subscription_id: 1 })).toBe(200);
    expect(await send({ ...base, owner_id: 1 })).toBe(200);
    expect(mocks.syncActivity).not.toHaveBeenCalled();
  });

  it("logger at en hendelse er mottatt og behandlet", async () => {
    await send({ ...base, aspect_type: "update" });
    expect(messages("log")).toEqual(["Hendelse mottatt", "Hendelse behandlet"]);
  });

  it("logger hvorfor en hendelse ikke ble behandlet", async () => {
    await send({ ...base, subscription_id: 1 });
    expect(messages("warn")).toEqual([expect.stringContaining("STRAVA_SUBSCRIPTION_ID")]);
    mocks.syncActivity.mockRejectedValueOnce(new Error("Strava er nede"));
    await send(base);
    expect(messages("error")).toEqual(["Behandling av hendelse feilet"]);
  });

  it("avviser ugyldig innhold", async () => expect(await send("ikke json")).toBe(400));

  it("svarer på Stravas verifisering bare med riktig token", async () => {
    vi.stubEnv("STRAVA_VERIFY_TOKEN", "v");
    const verify = (token: string) => GET(new NextRequest(`${URL_}?hub.mode=subscribe&hub.challenge=abc&hub.verify_token=${token}`));
    expect(await (await verify("v")).json()).toEqual({ "hub.challenge": "abc" });
    expect((await verify("x")).status).toBe(403);
  });
});
