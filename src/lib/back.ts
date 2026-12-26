// Hvor tilbakeknappen øverst til venstre fører. Rene funksjoner, så reglene kan testes uten nettleser.
//
// Faste foreldre: Reisen går til turlisten, og alt annet på en tur går til Reisen.
// Sider som kan åpnes fra flere steder (en gruppe, profilen, installering) går dit man kom fra.

/**
 * Sidene man har vært innom, eldst først. Den siste er siden man er på.
 * `reachable` er indeksen til den eldste siden vi vet at nettleserens egen historikk kan gå tilbake til.
 */
export type Trail = { paths: readonly string[]; reachable: number };
export type BackTarget = { href: string; label: string };

export const EMPTY_TRAIL: Trail = { paths: [], reachable: 0 };
const MAX_PATHS = 50;

const TRIP_LABELS: Record<string, string> = {
  sidequests: "Oppgaver", plan: "Plan", hint: "Hint", pakkeliste: "Pakking", gjengen: "Gjengen", betaling: "Betaling",
};

function tripPath(path: string) {
  const [root, id, section, detail] = path.split("/").filter(Boolean);
  return root === "tur" && id ? { base: `/tur/${id}`, section, detail } : null;
}

const isTaskForm = ({ section, detail }: { section?: string; detail?: string }) =>
  section === "sidequests" && (detail === "oppgave" || detail === "gruppe");

function label(path: string, home: string): string {
  if (path === "/profil") return "Profil";
  const trip = tripPath(path);
  if (!trip) return home;
  if (!trip.section) return "Reisen";
  return trip.section === "sidequests" && trip.detail ? "Gruppen" : TRIP_LABELS[trip.section] ?? "Reisen";
}

/** Siden man var på før `path`. Under en sidevisning er `path` ikke lagt til i sporet ennå. */
function previousPath({ paths }: Trail, path: string): string | undefined {
  return paths.at(-1) === path ? paths.at(-2) : paths.at(-1);
}

export function backTarget(path: string, trail: Trail): BackTarget {
  const previous = previousPath(trail, path);
  const trip = tripPath(path);
  if (trip) {
    if (!trip.section) return { href: "/", label: "Alle turer" };
    const list = `${trip.base}/sidequests`;
    if (isTaskForm(trip)) {
      // Skjemaene åpnes fra lista eller en gruppe. De er aldri et sted å gå tilbake til.
      const from = previous && tripPath(previous);
      const group = from && from.base === trip.base && from.section === "sidequests" && from.detail && !isTaskForm(from);
      return group ? { href: previous, label: label(previous, "") } : { href: list, label: TRIP_LABELS.sidequests };
    }
    const fromList = trip.section === "sidequests" && trip.detail && previous !== trip.base;
    return fromList ? { href: list, label: TRIP_LABELS.sidequests } : { href: trip.base, label: "Reisen" };
  }
  const home = path === "/profil" ? "Alle turer" : "Forsiden";
  // Installering kan åpnes fra profilen, men ikke omvendt. Ellers ville de to pekt på hverandre.
  const cameFrom = previous && (tripPath(previous) || (path === "/installer" && previous === "/profil")) ? previous : "/";
  return { href: cameFrom, label: label(cameFrom, home) };
}

/** Hvor mange steg nettleseren må gå tilbake for å komme til `href`, eller 0 når vi ikke vet at den ligger der. */
export function stepsBack({ paths, reachable }: Trail, href: string): number {
  const current = paths.length - 1;
  const index = paths.slice(0, current).lastIndexOf(href);
  return index >= 0 && index >= reachable ? current - index : 0;
}

/** Sender bare videre til turen, så den er aldri et sted å gå tilbake til. */
const isPassThrough = (path: string | undefined) => path?.startsWith("/bli-med/") ?? false;

/** Ny side åpnet med en lenke, eller første side etter at appen ble lastet. */
export function pushed(trail: Trail, path: string): Trail {
  const last = trail.paths.length - 1;
  if (trail.paths[last] === path) return { ...trail, reachable: Math.min(trail.reachable, last) };
  const passedThrough = isPassThrough(trail.paths[last]);
  const all = [...(passedThrough ? trail.paths.slice(0, -1) : trail.paths), path];
  const paths = all.slice(-MAX_PATHS);
  const reachable = passedThrough ? paths.length - 1 : Math.max(0, trail.reachable - (all.length - paths.length));
  return { paths, reachable };
}

/** Tilbakeknappen vår gikk til den siste `path` i historikken. Vi valgte selv antall steg, så resten av sporet stemmer. */
export function wentBack(trail: Trail, path: string): Trail {
  const index = trail.paths.slice(0, -1).lastIndexOf(path);
  return index === -1 ? traversed(trail, path) : { ...trail, paths: trail.paths.slice(0, index + 1) };
}

/**
 * Nettleserens egen tilbake eller fram (sveip, knapp, meny). Den sier ikke hvor langt eller hvilken vei, og samme side kan
 * ligge flere ganger i historikken. Vi gjetter hvor man kom fra, men stoler ikke på historikken bak siden.
 */
export function traversed(trail: Trail, path: string): Trail {
  const index = trail.paths.slice(0, -1).lastIndexOf(path);
  const paths = index === -1 ? [...trail.paths, path] : trail.paths.slice(0, index + 1);
  return { paths, reachable: paths.length - 1 };
}

/** Tilbake med en vanlig lenke, når siden ikke lå i nettleserens historikk. Da vet vi ikke hva som ligger før den der. */
export function returned(trail: Trail, path: string): Trail {
  const index = trail.paths.lastIndexOf(path);
  const paths = index === -1 ? [path] : trail.paths.slice(0, index + 1);
  return { paths, reachable: paths.length - 1 };
}

/** Sporet fra før siden ble lastet på nytt, f.eks. etter en tur innom Strava. Ingenting av det kan nås med nettleserens tilbake. */
export function restored(stored: string | null): Trail {
  try {
    const paths: unknown = JSON.parse(stored ?? "[]");
    if (!Array.isArray(paths) || !paths.every((p) => typeof p === "string" && /^\/(?!\/)/.test(p))) return EMPTY_TRAIL;
    return { paths, reachable: paths.length };
  } catch {
    return EMPTY_TRAIL;
  }
}
