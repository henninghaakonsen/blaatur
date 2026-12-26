import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as webpush from "web-push";
import { isPushEndpoint } from "@/lib/push-rules";

let user: { id: string } | null;
let dbError: { message: string } | null;
vi.mock("server-only", () => ({}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), connection: async () => {} }));
vi.mock("@/lib/supabase/server", () => {
  const from = () => ({
    delete: () => ({ eq: async () => ({ error: dbError }) }),
    insert: async () => ({ error: dbError }),
    select: () => ({ in: () => ({ eq: async () => ({ data: [], error: null }) }) }),
  });
  return { getUser: async () => ({ user, supabase: { from } }), createAdminClient: () => ({ from }) };
});

const request = (body: string, path = "/api/push") => new NextRequest(`https://blatur.test${path}`, { method: "POST", body });
const valid = JSON.stringify({ subscription: { endpoint: "https://web.push.apple.com/1", keys: { p256dh: "p", auth: "a" } } });
const keys = webpush.generateVAPIDKeys();

beforeEach(() => {
  vi.resetModules();
  user = { id: "meg" };
  dbError = null;
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", keys.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
  vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
});

describe("GET /api/push", () => {
  it("svarer med den offentlige nøkkelen", async () => {
    const res = await (await import("./route")).GET();
    expect(await res.json()).toEqual({ publicKey: keys.publicKey });
  });

  it.each([
    ["den offentlige nøkkelen mangler", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", ""],
    ["den private nøkkelen mangler", "VAPID_PRIVATE_KEY", ""],
    ["avsenderen er ugyldig", "VAPID_SUBJECT", "ikke en adresse"],
  ])("svarer 503 når %s", async (_, name, value) => {
    vi.stubEnv(name, value);
    expect((await (await import("./route")).GET()).status).toBe(503);
  });
});

describe("POST og DELETE /api/push", () => {
  it("svarer at testvarselet ikke ble sendt når ingen enhet fikk det", async () => {
    const res = await (await import("./route")).POST(request(valid));
    expect(await res.json()).toEqual({ testSent: false });
  });

  it("avviser ugyldig innhold og uinnloggede", async () => {
    const { POST } = await import("./route");
    expect((await POST(request("ikke json"))).status).toBe(400);
    expect((await POST(request(valid.replace("web.push.apple.com", "intern.test")))).status).toBe(400);
    user = null;
    expect((await POST(request(valid))).status).toBe(401);
  });

  it("melder feil når databasen feiler, uten å vise detaljene", async () => {
    dbError = { message: "hemmelig" };
    const { POST, DELETE } = await import("./route");
    const saved = await POST(request(valid));
    expect(saved.status).toBe(500);
    expect(await saved.text()).not.toContain("hemmelig");
    expect((await DELETE(request('{"endpoint":"https://web.push.apple.com/1"}'))).status).toBe(500);
  });
});

describe("isPushEndpoint", () => {
  it.each([
    ["https://web.push.apple.com/x", true], ["https://fcm.googleapis.com/fcm/send/x", true],
    ["https://updates.push.services.mozilla.com/x", true], ["https://db5p.notify.windows.com/w/?token=x", true],
    ["http://web.push.apple.com/x", false], ["https://web.push.apple.com.ond.test/x", false],
    ["https://web.push.apple.com:8443/x", false], ["https://169.254.169.254/", false], [undefined, false],
  ])("%s gir %s", (endpoint, expected) => expect(isPushEndpoint(endpoint)).toBe(expected));
});

describe("POST /api/push/feil", () => {
  it("logger bare kjente årsaker og navn på feil", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { POST } = await import("./feil/route");
    expect((await POST(request('{"reason":"subscribe","name":"AbortError"}'))).status).toBe(204);
    expect(warn.mock.calls[0][0]).toContain('"errorName":"AbortError"');
    await POST(request('{"reason":"subscribe","name":"meg@example.com"}'));
    expect(warn.mock.calls[1][0]).not.toContain("example.com");
    expect((await POST(request('{"reason":"noe annet"}'))).status).toBe(400);
  });
});
