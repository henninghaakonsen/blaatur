import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (event: unknown) => void;
const START = "oppstartssiden";
const NETWORK = "nettet";

let onFetch: Handler;
let onClick: Handler;
const matchAll = vi.fn();
const openWindow = vi.fn();
const match = vi.fn();
let savedHome: string | undefined;
beforeEach(() => {
  match.mockReset().mockResolvedValue(START);
  savedHome = undefined;
  const handlers: Record<string, Handler> = {};
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      addEventListener: (type: string, handler: Handler) => { handlers[type] = handler; },
      location: { origin: "https://blatur.test" },
      clients: { matchAll, openWindow },
    },
    caches: { match, open: async () => ({ match: async () => savedHome, delete: async () => { savedHome = undefined; } }) },
    fetch: async () => NETWORK,
    URL,
  });
  onFetch = handlers.fetch;
  onClick = handlers.notificationclick;
});

/** Svaret fra service workeren, eller undefined når den lar nettleseren hente siden selv. */
async function visit(path: string, request: object = {}) {
  const respondWith = vi.fn();
  onFetch({ request: { url: `https://blatur.test${path}`, mode: "navigate", method: "GET", referrer: "", ...request }, respondWith });
  return respondWith.mock.calls[0]?.[0];
}

describe("oppstart fra hjemskjermen", () => {
  it("viser den lagrede forsiden, men bare én gang", async () => {
    savedHome = "forsiden";
    expect(await visit("/")).toBe("forsiden");
    expect(await visit("/")).toBe(START);
  });

  it("viser den lagrede oppstartssiden med en gang", async () => {
    expect(await visit("/")).toBe(START);
  });

  it("henter forsiden fra nettet når oppstartssiden ikke er lagret eller lageret feiler", async () => {
    match.mockResolvedValueOnce(undefined);
    expect(await visit("/")).toBe(NETWORK);
    match.mockRejectedValueOnce(new Error("lageret er utilgjengelig"));
    expect(await visit("/")).toBe(NETWORK);
  });

  it("fanger aldri adressen oppstartssiden går videre til", async () => {
    const next = readFileSync("public/oppstart/start.html", "utf8").match(/location\.replace\("([^"]+)"\)/)?.[1];
    expect(next).toBeDefined();
    expect(await visit(next!)).toBeUndefined();
  });

  it("lar innlogging, andre sider og klikk inne i appen være", async () => {
    expect(await visit("/?code=abc")).toBeUndefined();
    expect(await visit("/tur/1")).toBeUndefined();
    expect(await visit("/", { referrer: "https://blatur.test/profil" })).toBeUndefined();
    expect(await visit("/", { mode: "cors" })).toBeUndefined();
  });
});

describe("klikk på varsel", () => {
  it("henter fram appen når den ble åpnet fra hjemskjermen", async () => {
    const focus = vi.fn();
    matchAll.mockResolvedValue([{ url: "https://blatur.test/?apnet=1", focus }]);
    let done: Promise<unknown> | undefined;

    onClick({ notification: { close: () => {}, data: { url: "/" } }, waitUntil: (p: Promise<unknown>) => { done = p; } });
    await done;

    expect(focus).toHaveBeenCalledOnce();
    expect(openWindow).not.toHaveBeenCalled();
  });
});
