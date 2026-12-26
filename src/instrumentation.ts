import type { Instrumentation } from "next";
import { createLogger } from "@/lib/log";

const log = createLogger("server");

/**
 * Alle feil som ikke er fanget opp andre steder. «digest» er feilkoden brukeren ser på feilsiden.
 * Adressen logges bare som mønster (routePath): den ekte kan ha invitasjonskoder, innloggingskoder og demo-nøkkelen.
 */
export const onRequestError: Instrumentation.onRequestError = (err, request, context) => {
  log.error({ err, method: request.method, route: context.routePath, routeType: context.routeType }, "Uventet feil");
};
