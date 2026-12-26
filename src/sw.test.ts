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
type Saved = { headers: Headers };
let saved: Saved | undefined;
const savedCopy = (path: string): Saved => ({ headers: new Headers({ "X-Blatur-Path": path }) });
beforeEach(() => {
  match.mockReset().mockResolvedValue(START);
  saved = undefined;
  const handlers: Record<string, Handler> = {};
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      addEventListener: (type: string, handler: Handler) => { handlers[type] = handler; },
      location: { origin: "https://blatur.test" },
      clients: { matchAll, openWindow },
    },
    caches: { match, open: async () => ({ match: async () => saved, delete: async () => { saved = undefined; } }) },
    fetch: async () => NETWORK,
    Response: { redirect: (to: string) => `videre til ${to}` },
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
  it("går rett til den lagrede turen, og viser kopien bare én gang", async () => {
    const trip = savedCopy("/tur/1");
    saved = trip;
    expect(await visit("/")).toBe("videre til /tur/1");
    expect(await visit("/tur/1")).toBe(trip);
    expect(await visit("/tur/1")).toBe(NETWORK);
    expect(await visit("/")).toBe(START);
  });

  it("viser den lagrede forsiden når ingen tur kommer", async () => {
    const home = savedCopy("/");
    saved = home;
    expect(await visit("/apne")).toBe("videre til /");
    expect(await visit("/")).toBe(home);
  });

  it("viser ikke den lagrede turen på en annen tur", async () => {
    saved = savedCopy("/tur/1");
    expect(await visit("/tur/2")).toBe(NETWORK);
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
    expect(await visit("/tur/1", { referrer: "https://blatur.test/" })).toBeUndefined();
    expect(await visit("/profil")).toBeUndefined();
    expect(await visit("/", { referrer: "https://blatur.test/profil" })).toBeUndefined();
    expect(await visit("/", { mode: "cors" })).toBeUndefined();
    expect(await visit("/", { isReloadNavigation: true })).toBeUndefined();
  });
});

describe("klikk på varsel", () => {
  it("henter fram den åpne appen og ber den gå til siden, selv om brukeren har gått videre", async () => {
    const focus = vi.fn();
    const postMessage = vi.fn();
    matchAll.mockResolvedValue([{ url: "https://blatur.test/tur/1", focus, postMessage }]);
    let done: Promise<unknown> | undefined;

    onClick({ notification: { close: () => {}, data: { url: "/tur/1" } }, waitUntil: (p: Promise<unknown>) => { done = p; } });
    await done;

    expect(focus).toHaveBeenCalledOnce();
    expect(postMessage).toHaveBeenCalledWith({ open: "/tur/1" });
    expect(openWindow).not.toHaveBeenCalled();
  });
});
