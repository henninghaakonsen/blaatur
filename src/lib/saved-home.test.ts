import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HOME_CACHE, HOME_KEY, isStale, saveHome } from "./saved-home";

const put = vi.fn();
const respond = (res: Partial<Response>) => vi.stubGlobal("fetch", async () => ({ ok: true, redirected: false, text: async () => "<html>", ...res }));
beforeEach(() => {
  put.mockReset();
  vi.stubGlobal("caches", { open: async () => ({ put }) });
});

describe("lagret forside", () => {
  it("lagres som en hel side", async () => {
    respond({});
    await saveHome(new AbortController().signal);
    expect(put).toHaveBeenCalledWith(HOME_KEY, expect.any(Response));
  });

  it("lagres ikke ved feil, videresending eller når brukeren har gått videre", async () => {
    respond({ ok: false });
    await saveHome(new AbortController().signal);
    respond({ redirected: true });
    await saveHome(new AbortController().signal);
    respond({});
    await saveHome(AbortSignal.abort());
    expect(put).not.toHaveBeenCalled();
  });

  it("er gammel når den ikke kommer rett fra serveren", () => {
    expect(isStale(0, 2_000)).toBe(false);
    expect(isStale(0, 60_000)).toBe(true);
  });

  it("har samme navn i service workeren", () => {
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw).toContain(`caches.open("${HOME_CACHE}")`);
    expect(sw).toContain(`"${HOME_KEY}"`);
  });
});
