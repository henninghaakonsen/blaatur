import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin, type Tables } from "@/test/fake-admin";

let tables: Tables;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => fakeAdmin(tables) }));

const ME = "meg", ATHLETE = 77;
const HOUR = 3_600_000, DAY = 24 * HOUR;
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();
const account = (over = {}) => ({ user_id: ME, athlete_id: ATHLETE, access_token: "a1", refresh_token: "r1", expires_at: iso(5 * HOUR), ...over });
const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const activity = (id: number, over = {}) => ({ id, athlete: { id: ATHLETE }, name: "Tur", sport_type: "Run", distance: 5000, moving_time: 1500, total_elevation_gain: 10, start_date: "2027-01-01T10:00:00Z", ...over });
const newToken = () => json({ access_token: "a2", refresh_token: "r2", expires_at: Math.floor((Date.now() + 6 * HOUR) / 1000) });
const revoked = () => json({ message: "Bad Request", errors: [{ resource: "RefreshToken", field: "refresh_token", code: "invalid" }] }, 400);

/** Svar fra Strava, i rekkefølge per adresse. Et kall uten svar igjen feiler testen, så uventede kall oppdages. */
let replies: { token: (() => Response)[]; api: (() => Response)[]; revoke: (() => Response)[] };
let calls: string[];
let strava: typeof import("./strava");

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  vi.resetModules(); // nullstiller kvotepausen
  vi.stubEnv("STRAVA_CLIENT_ID", "1");
  vi.stubEnv("STRAVA_CLIENT_SECRET", "s");
  for (const m of ["error", "warn", "log"] as const) vi.spyOn(console, m).mockImplementation(() => {});
  tables = {
    strava_accounts: [account()],
    workouts: [{ id: "w1", user_id: ME, source: "strava", strava_id: 1 }, { id: "w2", user_id: ME, source: "manual", strava_id: null }],
  };
  replies = { token: [], api: [], revoke: [] };
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const kind = url.endsWith("/oauth/token") ? "token" : url.endsWith("/oauth/revoke") ? "revoke" : "api";
    calls.push(kind);
    const next = replies[kind].shift();
    if (!next) throw new Error(`Uventet kall: ${url}`);
    return next();
  }));
  strava = await import("./strava");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

async function settle<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {});
  await vi.runAllTimersAsync();
  return p;
}
const logged = () => (["log", "warn", "error"] as const).flatMap((m) => vi.mocked(console[m]).mock.calls.map(([line]) => JSON.parse(line as string)));
const expectForgotten = () => {
  expect(tables.strava_accounts).toEqual([]);
  expect(tables.workouts.map((w) => w.id)).toEqual(["w2"]);
};
const expectKept = () => {
  expect(tables.strava_accounts).toHaveLength(1);
  expect(tables.workouts).toHaveLength(2);
};

describe("fornying av token", () => {
  beforeEach(() => { tables.strava_accounts = [account({ expires_at: iso(-HOUR) })]; });

  it("lagrer nytt access og refresh token", async () => {
    replies.token = [newToken];
    expect(await settle(strava.getAccessToken(ME))).toBe("a2");
    expect(tables.strava_accounts[0]).toMatchObject({ access_token: "a2", refresh_token: "r2" });
  });

  it("sletter koblingen og Strava-øktene når refresh tokenet er avvist, og beholder manuelle økter", async () => {
    replies.token = [revoked];
    expect(await settle(strava.getAccessToken(ME))).toBeNull();
    expectForgotten();
    expect(calls).toEqual(["token"]);
  });

  it("sletter ingenting når et samtidig kall rakk å fornye tokenet", async () => {
    replies.token = [() => { setTimeout(() => { tables.strava_accounts = [account({ access_token: "a9", refresh_token: "r9" })]; }, 500); return revoked(); }];
    expect(await settle(strava.getAccessToken(ME))).toBe("a9");
    expectKept();
  });

  it.each([
    ["feil i appens nøkler", () => json({ errors: [{ resource: "Application", field: "client_secret", code: "invalid" }] }, 401)],
    ["Strava er nede", () => new Response("", { status: 503 })],
    ["nettverksfeil", () => { throw new TypeError("fetch failed"); }],
  ])("sletter ingenting ved %s", async (_, reply) => {
    replies.token = [reply];
    await expect(settle(strava.getAccessToken(ME))).rejects.toThrow();
    expectKept();
  });
});

describe("401 fra API-et", () => {
  it("rydder koblingen når tilgangen er trukket tilbake", async () => {
    replies.api = [() => json({}, 401)];
    replies.token = [revoked];
    expect(await settle(strava.syncActivity(ME, ATHLETE, 5))).toBeNull();
    expectForgotten();
  });

  it("prøver bare én gang til etter fornying, uten løkke", async () => {
    replies.api = [() => json({}, 401), () => json({}, 401)];
    replies.token = [newToken];
    await expect(settle(strava.syncActivity(ME, ATHLETE, 5))).rejects.toThrow("401");
    expect(calls).toEqual(["api", "token", "api"]);
    expectKept();
  });
});

describe("kvote", () => {
  it("stopper videre kall etter 429", async () => {
    replies.api = [() => json({}, 429)];
    await expect(settle(strava.syncActivity(ME, ATHLETE, 5))).rejects.toThrow("429");
    await expect(settle(strava.syncActivity(ME, ATHLETE, 6))).rejects.toThrow("kvoten");
    expect(calls).toEqual(["api"]);
  });

  it("stopper historikken når det meste av kvoten er brukt", async () => {
    const page = Array.from({ length: 200 }, (_, i) => activity(100 + i));
    replies.api = [() => json(page, 200, { "X-RateLimit-Limit": "400,4000", "X-RateLimit-Usage": "330,900" })];
    expect(await settle(strava.backfill(ME, new Date()))).toBe(200);
    expect(calls).toEqual(["api"]);
  });
});

describe("aktiviteter", () => {
  it("lagrer en ny aktivitet", async () => {
    replies.api = [() => json(activity(5))];
    await settle(strava.syncActivity(ME, ATHLETE, 5));
    expect(tables.workouts).toContainEqual(expect.objectContaining({ strava_id: 5, source: "strava", distance_m: 5000 }));
  });

  it("sletter en aktivitet som er blitt privat", async () => {
    replies.api = [() => json(activity(1, { visibility: "only_me" }))];
    await settle(strava.syncActivity(ME, ATHLETE, 1));
    expect(tables.workouts.map((w) => w.id)).toEqual(["w2"]);
  });

  it("beholder økta ved 403, som kan gjelde hele appen", async () => {
    replies.api = [() => json({}, 403)];
    await expect(settle(strava.syncActivity(ME, ATHLETE, 1))).rejects.toThrow("403");
    expectKept();
  });

  it("ignorerer en aktivitet som tilhører en annen utøver", async () => {
    replies.api = [() => json(activity(1, { athlete: { id: 5 } }))];
    expect(await settle(strava.syncActivity(ME, ATHLETE, 1))).toBeNull();
    expect(tables.workouts[0]).toEqual({ id: "w1", user_id: ME, source: "strava", strava_id: 1 });
  });

  it("hopper over urimelige økter i historikken, men tar med resten", async () => {
    replies.api = [() => json([activity(5), activity(6, { distance: 9_000_000 })]), () => json([])];
    await settle(strava.backfill(ME, new Date()));
    expect(tables.workouts.map((w) => w.strava_id)).toEqual([1, null, 5]);
  });

  it("fortsetter til neste side selv om en side ikke er full", async () => {
    replies.api = [() => json([activity(5)]), () => json([activity(6)]), () => json([])];
    expect(await settle(strava.backfill(ME, new Date()))).toBe(2);
    expect(tables.workouts.map((w) => w.strava_id)).toEqual([1, null, 5, 6]);
  });

  it("tar med Stravas forklaring i feilen", async () => {
    replies.api = [() => json({ errors: [{ field: "after" }] }, 400)];
    await expect(settle(strava.backfill(ME, new Date()))).rejects.toThrow(/400.*after/);
  });

  it("lar ingen Strava-økter ligge igjen når brukeren kobler fra under henting", async () => {
    replies.api = [() => { tables.strava_accounts = []; return json([activity(5)]); }];
    await settle(strava.backfill(ME, new Date()));
    expectForgotten();
  });

  it("sletter etter delete-hendelse når Strava sier at økta er borte", async () => {
    replies.api = [() => json({}, 404)];
    await settle(strava.removeActivity(ME, ATHLETE, 1, false));
    expect(tables.workouts.map((w) => w.id)).toEqual(["w2"]);
  });

  it("kaller ikke Strava for en slettet økt vi ikke har", async () => {
    await settle(strava.removeActivity(ME, ATHLETE, 999, true));
    expect(calls).toEqual([]);
  });

  it("sletter når Strava er nede bare hvis avsenderen er sjekket", async () => {
    replies.api = [() => json({}, 503), () => json({}, 503)];
    await expect(settle(strava.removeActivity(ME, ATHLETE, 1, false))).rejects.toThrow("503");
    expectKept();
    await settle(strava.removeActivity(ME, ATHLETE, 1, true));
    expect(tables.workouts.map((w) => w.id)).toEqual(["w2"]);
  });
});

describe("logging", () => {
  it("oppsummerer hvor mange økter som ble hentet, lagret og filtrert bort", async () => {
    replies.api = [() => json([activity(5), activity(6, { visibility: "only_me" }), activity(7, { distance: 9_000_000 })]), () => json([])];
    await settle(strava.backfill(ME, new Date()));
    expect(logged()).toContainEqual(expect.objectContaining({
      level: "info", component: "strava", msg: "Strava-historikk ferdig", userId: ME,
      pages: 1, fetched: 3, saved: 1, skippedPrivate: 1, skippedInvalid: 1, stoppedBy: "ingen flere",
    }));
  });

  it("melder null lagrede økter når brukeren kobler fra underveis", async () => {
    replies.api = [() => { tables.strava_accounts = []; return json([activity(5)]); }];
    await settle(strava.backfill(ME, new Date()));
    expect(logged()).toContainEqual(expect.objectContaining({ msg: "Strava-historikk ferdig", saved: 0, stoppedBy: "frakoblet" }));
  });

  it("logger kall til Strava uten tokens, Strava-id-er eller navn på økter", async () => {
    tables.strava_accounts = [account({ access_token: "hemmelig1", refresh_token: "hemmelig2", expires_at: iso(-HOUR) })];
    replies.token = [() => json({ access_token: "hemmelig3", refresh_token: "hemmelig4", expires_at: 2_000_000_000 })];
    replies.api = [() => json(activity(987654321, { name: "Hemmeligtur" }))];
    await settle(strava.syncActivity(ME, ATHLETE, 987654321));
    expect(logged().map((l) => l.msg)).toEqual(["Strava svarte", "Strava-token fornyet", "Strava svarte", "Økt fra Strava lagret"]);
    expect(logged()[2]).toMatchObject({ method: "GET", path: "/api/v3/activities/:id", status: 200 });
    expect(JSON.stringify(logged())).not.toMatch(/hemmelig|987654321/i);
  });
});

describe("hendelse om avkobling", () => {
  it("sletter koblingen når Strava bekrefter", async () => {
    replies.token = [revoked];
    await settle(strava.confirmDeauthorization(ME));
    expectForgotten();
  });

  it.each([["tokenet fortsatt virker (forfalsket hendelse)", newToken], ["Strava er nede", () => json({}, 503)]])(
    "beholder alt når %s, og lar den daglige jobben sjekke på nytt", async (_, reply) => {
      replies.token = [reply];
      await settle(strava.confirmDeauthorization(ME));
      expectKept();
      expect(tables.strava_accounts[0].expires_at).toBe(new Date(0).toISOString());
    });
});

describe("daglig opprydding", () => {
  it("sjekker bare gamle koblinger, fjerner de døde og henter ingen aktiviteter", async () => {
    tables.strava_accounts = [
      account({ user_id: "død", expires_at: iso(-60 * DAY) }),
      account({ user_id: "gammel", refresh_token: "g", expires_at: iso(-40 * DAY) }),
      account({ user_id: "ny", expires_at: iso(-DAY) }),
    ];
    replies.token = [revoked, newToken];
    expect(await settle(strava.cleanUpStaleAccounts())).toBe(1);
    expect(tables.strava_accounts.map((a) => a.user_id)).toEqual(["gammel", "ny"]);
    expect(calls).toEqual(["token", "token"]);
  });

  it("gir seg når Strava er nede", async () => {
    tables.strava_accounts = ["a", "b"].map((user_id) => account({ user_id, expires_at: iso(-60 * DAY) }));
    replies.token = [() => json({}, 503)];
    expect(await settle(strava.cleanUpStaleAccounts())).toBe(0);
    expect(calls).toEqual(["token"]);
    expect(tables.strava_accounts).toHaveLength(2);
  });
});

describe("til- og frakobling", () => {
  it.each([["Strava svarer", () => new Response(null, { status: 200 }), 1], ["Strava er nede", () => json({}, 503), 2]])(
    "frakobling i appen trekker tilgangen tilbake og sletter lokalt når %s", async (_, reply, attempts) => {
      replies.revoke = Array(attempts).fill(reply);
      await settle(strava.deauthorize(ME));
      expectForgotten();
      expect(calls).toHaveLength(attempts);
      const [url, init] = vi.mocked(fetch).mock.calls[0];
      expect(url).toBe("https://www.strava.com/oauth/revoke");
      expect(init?.body).toBe("token=r1&token_type_hint=refresh_token");
    });

  const tokens = (id: number) => ({ access_token: "n", refresh_token: "n", expires_at: 2_000_000_000, athlete: { id } });

  it("trekker tilbake tilgangen selv om kvoten er brukt opp", async () => {
    replies.api = [() => json({}, 429)];
    replies.revoke = [() => new Response(null)];
    await expect(settle(strava.syncActivity(ME, ATHLETE, 5))).rejects.toThrow("429");
    await settle(strava.deauthorize(ME));
    expect(calls).toEqual(["api", "revoke"]);
  });

  it("bytte av Strava-konto trekker tilbake den gamle", async () => {
    replies.revoke = [() => new Response(null)];
    await settle(strava.connectAccount(ME, tokens(88)));
    expect(calls).toEqual(["revoke"]);
    expect(tables.strava_accounts).toEqual([expect.objectContaining({ user_id: ME, athlete_id: 88 })]);
    expect(tables.workouts.map((w) => w.id)).toEqual(["w2"]);
  });

  it("ny tilkobling med samme konto beholder øktene", async () => {
    await settle(strava.connectAccount(ME, tokens(ATHLETE)));
    expect(calls).toEqual([]);
    expectKept();
  });

  it("kontoen flyttes når en annen bruker kobler den til", async () => {
    await settle(strava.connectAccount("annen", tokens(ATHLETE)));
    expect(tables.strava_accounts.map((a) => a.user_id)).toEqual(["annen"]);
    expect(tables.workouts.map((w) => w.id)).toEqual(["w2"]);
  });

  it("delvis godkjenning trekkes tilbake, så den ikke teller som tilkoblet", async () => {
    replies.token = [() => json(tokens(ATHLETE))];
    replies.revoke = [() => new Response(null)];
    await settle(strava.rejectPartialAccess("kode"));
    expect(calls).toEqual(["token", "revoke"]);
    expectForgotten();
  });
});
