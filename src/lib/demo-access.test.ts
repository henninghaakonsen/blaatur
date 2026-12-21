import { describe, expect, it } from "vitest";
import { demoAccess } from "./demo-access";

const SECRET = "hemmelig-demo-1234567890";

describe("demoAccess", () => {
  it("blokkerer /demo i produksjon", () => {
    expect(demoAccess("/demo", SECRET, false)).toEqual({ kind: "block" });
    expect(demoAccess("/demo/noe", SECRET, false)).toEqual({ kind: "block" });
  });

  it("skriver den hemmelige stien om til /demo", () => {
    expect(demoAccess(`/${SECRET}`, SECRET, false)).toEqual({ kind: "rewrite", to: "/demo" });
  });

  it("slipper /demo gjennom lokalt (next dev)", () => {
    expect(demoAccess("/demo", undefined, true)).toEqual({ kind: "pass" });
  });

  it("er av når DEMO_SECRET mangler, er for kort eller har rare tegn", () => {
    for (const s of [undefined, "", "kort", "har mellomrom i seg her!!"]) {
      expect(demoAccess(`/${s ?? ""}`, s, false).kind).not.toBe("rewrite");
      expect(demoAccess("/demo", s, false)).toEqual({ kind: "block" });
    }
  });

  it("rører ikke vanlige sider", () => {
    for (const p of ["/", "/tur/1", "/demonstrasjon", "/profil"]) expect(demoAccess(p, SECRET, false)).toEqual({ kind: "pass" });
  });
});
