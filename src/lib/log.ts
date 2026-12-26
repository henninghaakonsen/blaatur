import pino, { type DestinationStream, type Logger } from "pino";

// Strukturert logging: én JSON-linje per hendelse. Ta med nok til å spore hva som skjedde, men bare interne id-er og tall:
// aldri tokens, navn, e-post, Strava-id-er, invitasjonskoder eller innhold fra turen (planen er hemmelig for deltakerne).

const MAX_CAUSES = 3;
// Postgres gjentar ugyldig inndata i meldingen: invalid input syntax for type date: "det brukeren skrev".
const ECHOED_INPUT = /((?:invalid input|out of range)[^:"\n]*): ".*"/g;
const text = (v: unknown) => (typeof v === "string" ? v.replace(ECHOED_INPUT, "$1") : typeof v === "number" ? v : undefined);

/** Feilkode fra en adresse, for eksempel access_denied. Adressen kan inneholde hva som helst, så alt annet utelates. */
export const errorCode = (v: string | null) => (v && /^[a-z_]{1,50}$/.test(v) ? v : undefined);

/**
 * Tar bare med kjente felter. Feil fra Postgres kan ha hele raden i «details», og feil fra web-push har mottakerens
 * hemmelige adresse i «endpoint», så ukjente felter skal ikke i loggen.
 */
export function serializeError(e: unknown, depth = 0): Record<string, unknown> {
  if (typeof e !== "object" || e === null) return { message: String(e) };
  const { name, message, code, status, statusCode, digest, stack, cause } = e as Record<string, unknown>;
  return {
    type: text(name), message: text(message), code: text(code), status: text(status) ?? text(statusCode), digest: text(digest), stack: text(stack),
    ...(cause && depth < MAX_CAUSES ? { cause: serializeError(cause, depth + 1) } : {}),
  };
}

const WARN = pino.levels.values.warn;
const ERROR = pino.levels.values.error;

/**
 * Vercel setter nivået i loggvisningen ut fra hvilken console-metode som brukes, ikke ut fra «level» i JSON-en.
 * pino.metadata gjør at pino setter lastLevel før hver linje.
 */
const consoleStream: DestinationStream & { lastLevel: number } = {
  lastLevel: 0,
  write(line) {
    const json = line.trimEnd();
    if (this.lastLevel >= ERROR) console.error(json);
    else if (this.lastLevel >= WARN) console.warn(json);
    else console.log(json);
  },
};
Object.assign(consoleStream, { [Symbol.for("pino.metadata")]: true });

// Sikkerhetsnett hvis noen likevel logger et helt objekt.
const SECRET_KEYS = ["access_token", "refresh_token", "client_secret", "authorization", "code", "email", "endpoint", "p256dh", "auth"];

const root = pino({
  base: undefined, // pid og hostname sier ingenting i en serverløs funksjon
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) },
  serializers: { err: (e) => serializeError(e) },
  redact: SECRET_KEYS.flatMap((k) => (k === "code" ? [k] : [k, `*.${k}`])), // «err.code» er en feilkode og skal med
}, consoleStream);

/** Logger for én del av appen. Feil legges i feltet «err»: `log.error({ err, userId }, "Hva som feilet")`. */
export const createLogger = (component: string): Logger => root.child({ component });
