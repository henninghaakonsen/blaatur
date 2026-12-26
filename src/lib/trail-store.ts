// Hvor man har vært i denne fanen. Reglene ligger i back.ts, her er bare det som må huskes i nettleseren.
import { pushed, restored, returned, stepsBack, traversed, wentBack, type Trail } from "@/lib/back";

const STORAGE_KEY = "blatur-trail";
const listeners = new Set<() => void>();
let trail: Trail | null = null;
/** Siden nettleserens egen tilbake eller fram er på vei til. */
let traversingTo: string | null = null;
/** Siden tilbakeknappen er på vei til i nettleserens historikk. */
let goingBackTo: string | null = null;
const GO_BACK_TIMEOUT_MS = 1000;
let goBackTimer: ReturnType<typeof setTimeout> | undefined;
/** Siden tilbakeknappen er på vei til med en vanlig lenke. */
let returningTo: string | null = null;

export function readTrail(): Trail {
  if (trail) return trail;
  let stored: string | null = null;
  try { stored = sessionStorage.getItem(STORAGE_KEY); } catch { /* Lagring er slått av: tilbake bruker de faste foreldrene. */ }
  trail = restored(stored);
  return trail;
}

function saveTrail(next: Trail) {
  trail = next;
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next.paths)); } catch { /* Sporet virker fortsatt til siden lastes på nytt. */ }
  listeners.forEach((notify) => notify());
}

export function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

/** Nettleseren er på vei til en annen side med tilbake eller fram. */
export function traversing(to: string) {
  clearTimeout(goBackTimer);
  if (goingBackTo === to) return;
  goingBackTo = null;
  traversingTo = to === readTrail().paths.at(-1) ? null : to;
}

/** En ny side vises. */
export function arrived(path: string) {
  const move = goingBackTo === path ? wentBack : traversingTo === path ? traversed : returningTo === path ? returned : pushed;
  goingBackTo = null;
  traversingTo = null;
  returningTo = null;
  saveTrail(move(readTrail(), path));
}

/** Går tilbake til `href` i nettleserens historikk. Svarer false når den ikke ligger der, og lenken må brukes i stedet. */
export function goBack(href: string): boolean {
  if (goingBackTo) return true; // et ekstra trykk mens forrige side lastes skal ikke gå enda et steg
  const steps = stepsBack(readTrail(), href);
  if (steps === 0) {
    returningTo = href;
    return false;
  }
  goingBackTo = href;
  // Skjer det ingenting, skal ikke knappen bli stående død.
  goBackTimer = setTimeout(() => { goingBackTo = null; }, GO_BACK_TIMEOUT_MS);
  history.go(-steps);
  return true;
}
