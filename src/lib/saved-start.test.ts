import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { START_CACHE, PATH_HEADER, START_KEY, isStale, saveStart } from "./saved-start";

const put = vi.fn();
const respond = (res: Partial<Response>) => vi.stubGlobal("fetch", async () => ({ ok: true, url: "https://blatur.test/tur/1", text: async () => "<html>", ...res }));
beforeEach(() => {
  put.mockReset();
  vi.stubGlobal("caches", { open: async () => ({ put }) });
});

describe("lagret oppstartsside", () => {
  it("lagres som en hel side", async () => {
    respond({});
    await saveStart(new AbortController().signal);
    const [key, saved] = put.mock.calls[0];
    expect(key).toBe(START_KEY);
    expect(saved.headers.get(PATH_HEADER)).toBe("/tur/1");
  });

  it("lagres ikke ved feil, videresending eller når brukeren har gått videre", async () => {
    respond({ ok: false });
    await saveStart(new AbortController().signal);
    respond({ url: "https://blatur.test/annet" });
    await saveStart(new AbortController().signal);
    respond({});
    await saveStart(AbortSignal.abort());
    expect(put).not.toHaveBeenCalled();
  });

  it("er gammel når den ikke kommer rett fra serveren", () => {
    expect(isStale(0, 2_000)).toBe(false);
    expect(isStale(0, 60_000)).toBe(true);
  });

  it("har samme navn i service workeren", () => {
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw).toContain(`caches.open("${START_CACHE}")`);
    expect(sw).toContain(`"${START_KEY}"`);
    expect(sw).toContain(`"${PATH_HEADER}"`);
  });
});
