import { createLogger } from "@/lib/log";

const log = createLogger("db");

function describe(pathname: string, method: string) {
  if (pathname.includes("/storage/v1/")) return { message: "Fillageret svarte", target: "storage" };
  const rest = pathname.split("/rest/v1/")[1];
  if (!rest) return { message: "Supabase Auth svarte", target: pathname };
  if (rest.startsWith("rpc/")) return { message: "Databasefunksjon kjørt", target: rest.slice("rpc/".length) };
  return { message: method === "GET" || method === "HEAD" ? "Data hentet" : "Data endret", target: rest };
}

// Antall rader i svaret. PostgREST oppgir det som «0-4/*», og «*/*» når det er tomt.
// Ved endringer er det alltid «*/*», så da vet vi ikke antallet.
function rowCount(res: Response, method: string) {
  if (method !== "GET" && method !== "HEAD") return undefined;
  const range = /^(?:(\d+)-(\d+)|\*)\//.exec(res.headers.get("content-range") ?? "");
  if (!range) return undefined;
  return range[1] === undefined ? 0 : Number(range[2]) - Number(range[1]) + 1;
}

/**
 * fetch for Supabase-klientene på serveren. Logger hvert kall med tabell, tid og antall rader. Parametrene i adressen og
 * innholdet logges aldri: der ligger filtre, navn og koder. «as» er «user» når RLS gjelder, og «system» for service role.
 */
export function loggedFetch(as: "user" | "system"): typeof fetch {
  return async (input, init) => {
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const { message, target } = describe(new URL(input instanceof Request ? input.url : input).pathname, method);
    const startedAt = performance.now();
    const about = () => ({ target, method, as, durationMs: Math.round(performance.now() - startedAt) });
    try {
      const res = await fetch(input, init);
      log[res.ok ? "info" : "warn"]({ ...about(), status: res.status, rows: rowCount(res, method) }, res.ok ? message : "Supabase svarte med en feil");
      return res;
    } catch (e) {
      log.error({ ...about(), err: e }, "Fikk ikke kontakt med Supabase");
      throw e;
    }
  };
}
