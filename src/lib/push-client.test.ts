import { beforeEach, describe, expect, it, vi } from "vitest";
import { disablePush, enablePush, PushError, reportPushError } from "./push-client";

const KEY = "BAEC";
let calls: string[];
let responses: Record<string, () => Response | Promise<Response>>;
let permission: NotificationPermission;
let subscribeError: Error | null;
let existing: ReturnType<typeof subscription> | null;
const subscription = (endpoint: string, key = [9]) => ({
  endpoint, options: { applicationServerKey: new Uint8Array(key).buffer }, toJSON: () => ({ endpoint }),
  unsubscribe: vi.fn(async () => { calls.push(`unsubscribe ${endpoint}`); return true; }),
});

beforeEach(() => {
  calls = [];
  permission = "granted";
  subscribeError = null;
  existing = null;
  responses = {
    GET: () => Response.json({ publicKey: KEY }),
    POST: () => Response.json({ testSent: true }),
    DELETE: () => Response.json({ ok: true }),
  };
  const reg = {
    pushManager: {
      getSubscription: async () => existing,
      subscribe: async () => {
        calls.push("subscribe");
        if (subscribeError) throw subscribeError;
        return subscription("ny");
      },
    },
  };
  vi.stubGlobal("Notification", { get permission() { return permission; }, requestPermission: async () => { calls.push("spør"); return permission; } });
  vi.stubGlobal("navigator", { serviceWorker: { register: async () => { calls.push("register"); return reg; }, ready: Promise.resolve(reg) } });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url}`);
    return responses[init.method!]();
  });
});

const reasonOf = (p: Promise<unknown>) => p.then(() => "ingen feil", (e) => (e as PushError).reason);

describe("enablePush", () => {
  it("spør om lov før noe annet, og sier fra om testvarselet ble sendt", async () => {
    expect(await enablePush()).toEqual({ testSent: true });
    expect(calls[0]).toBe("spør");
    expect(calls.at(-1)).toBe("POST /api/push");
  });

  it.each([["denied", "denied"], ["default", "dismissed"]] as const)("stopper når svaret på spørsmålet er %s", async (answer, reason) => {
    permission = answer;
    expect(await reasonOf(enablePush())).toBe(reason);
    expect(calls).toEqual(["spør"]);
  });

  it("sier fra når serveren mangler nøkkelen", async () => {
    responses.GET = () => new Response(null, { status: 503 });
    expect(await reasonOf(enablePush())).toBe("not-configured");
    expect(calls).not.toContain("subscribe");
  });

  it("fjerner et gammelt abonnement først, det kan ha en annen nøkkel", async () => {
    existing = subscription("gammel");
    await enablePush();
    expect(calls.indexOf("unsubscribe gammel")).toBeLessThan(calls.indexOf("subscribe"));
  });

  it("beholder et abonnement som virker, også når serveren feiler", async () => {
    existing = subscription("gammel", [4, 1, 2]); // KEY som bytes
    responses.POST = () => new Response(null, { status: 500 });
    expect(await reasonOf(enablePush())).toBe("server");
    expect(calls).not.toContain("subscribe");
    expect(existing.unsubscribe).not.toHaveBeenCalled();
  });

  it("gir en årsak når telefonen nekter", async () => {
    subscribeError = new DOMException("", "AbortError");
    expect(await reasonOf(enablePush())).toBe("subscribe");
  });

  it.each([[401, "signed-out"], [500, "server"]])("rydder opp når lagringen svarer %i", async (status, reason) => {
    responses.POST = () => new Response(null, { status });
    expect(await reasonOf(enablePush())).toBe(reason);
    expect(calls.at(-1)).toBe("unsubscribe ny");
  });

  it("sier fra når nettet er borte", async () => {
    responses.GET = () => Promise.reject(new TypeError("Load failed"));
    expect(await reasonOf(enablePush())).toBe("offline");
  });

  it("venter ikke for alltid på service workeren", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { serviceWorker: { register: async () => ({}), ready: new Promise(() => {}) } });
    const reason = reasonOf(enablePush());
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await reason).toBe("service-worker");
    vi.useRealTimers();
  });
});

describe("disablePush", () => {
  it("beholder abonnementet på enheten når serveren ikke fikk slettet det", async () => {
    existing = subscription("gammel");
    responses.DELETE = () => new Response(null, { status: 500 });
    expect(await reasonOf(disablePush())).toBe("server");
    expect(existing.unsubscribe).not.toHaveBeenCalled();
  });
});

describe("reportPushError", () => {
  it("sender årsaken og navnet på feilen til loggen", () => {
    const fetchSpy = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchSpy);
    expect(reportPushError(new PushError("subscribe", new DOMException("hemmelig", "AbortError")))).toBe("subscribe");
    expect(fetchSpy.mock.calls[0][0]).toBe("/api/push/feil");
    expect(fetchSpy.mock.calls[0][1].body).toBe('{"reason":"subscribe","name":"AbortError"}');
  });
});
