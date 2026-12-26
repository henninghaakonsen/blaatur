import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

const SUPABASE = "https://test.supabase.co";
const p256 = () => generateKeyPairSync("ec", { namedCurve: "P-256" });
const { publicKey, privateKey } = p256();
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** Sesjonskake slik @supabase/ssr lagrer den, med et token signert av nøkkelen. */
function sessionCookie(key: KeyObject) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const body = `${b64({ alg: "ES256", kid: "k1", typ: "JWT" })}.${b64({ sub: "meg", role: "authenticated", exp })}`;
  const token = `${body}.${sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  return `sb-test-auth-token=base64-${b64({ access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: "meg" } })}`;
}
const visit = (path: string, cookie?: string) => proxy(new NextRequest(`https://blatur.test${path}`, { headers: cookie ? { cookie } : {} }));

let calls: string[];
beforeEach(() => {
  calls = [];
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubGlobal("fetch", async (url: string | URL | Request) => {
    calls.push(new URL(url instanceof Request ? url.url : url).pathname);
    return Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "ES256", use: "sig", key_ops: ["verify"] }] });
  });
});

describe("innloggingssjekken i proxy", () => {
  it("slipper innloggede inn uten å spørre Supabase Auth om brukeren", async () => {
    const first = await visit("/tur/1", sessionCookie(privateKey));
    const second = await visit("/tur/1", sessionCookie(privateKey));

    expect(first.headers.get("location")).toBeNull();
    expect(second.headers.get("location")).toBeNull();
    // Bare de offentlige nøklene hentes, og bare én gang.
    expect(calls).toEqual(["/auth/v1/.well-known/jwks.json"]);
  });

  it("sender token med falsk signatur til forsiden", async () => {
    const res = await visit("/tur/1", sessionCookie(p256().privateKey));
    expect(res.headers.get("location")).toBe("https://blatur.test/?next=%2Ftur%2F1");
  });

  it("sender uinnloggede til forsiden, men lar åpne sider være", async () => {
    expect((await visit("/profil")).headers.get("location")).toBe("https://blatur.test/?next=%2Fprofil");
    expect((await visit("/personvern")).headers.get("location")).toBeNull();
  });
});
