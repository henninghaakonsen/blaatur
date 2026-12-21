// Demoen er et utviklerverktøy for å teste nye funksjoner, ikke en del av appen.
// Den nås bare på en hemmelig sti satt i DEMO_SECRET (f.eks. /3f9c2a…), som skrives om til /demo internt.
// Selve /demo gir 404 i produksjon. Uten DEMO_SECRET er demoen av. Lokalt (next dev) virker /demo som før.

/** Kortere hemmeligheter enn dette regnes som ikke satt, så ingen kan gjette seg fram. */
export const MIN_DEMO_SECRET_LENGTH = 16;

export type DemoAccess = { kind: "pass" } | { kind: "block" } | { kind: "rewrite"; to: string };

const isDemoPath = (p: string) => p === "/demo" || p.startsWith("/demo/");

export function demoAccess(pathname: string, secret: string | undefined, isDev: boolean): DemoAccess {
  const valid = secret && secret.length >= MIN_DEMO_SECRET_LENGTH && /^[A-Za-z0-9_-]+$/.test(secret) ? secret : null;
  if (valid && (pathname === `/${valid}` || pathname.startsWith(`/${valid}/`))) {
    return { kind: "rewrite", to: `/demo${pathname.slice(valid.length + 1)}` };
  }
  if (isDemoPath(pathname)) return isDev ? { kind: "pass" } : { kind: "block" };
  return { kind: "pass" };
}
