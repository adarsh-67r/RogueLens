import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import { createPrisma, type PrismaClient } from "@rogue-agent/db";
import type { TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { AppError, type ErrorEnvelope } from "@rogue-agent/shared";
import Fastify from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { actionRoutes } from "./routes/actions";
import { agentRoutes } from "./routes/agents";
import { consoleRoutes } from "./routes/console";
import { authRoutes } from "./routes/auth";
import { healthRoutes } from "./routes/health";
import { internalRoutes } from "./routes/internal";
import { telemetryRoutes } from "./routes/telemetry";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

export async function buildServer(
  opts: { prisma?: PrismaClient; trueforge?: TrueForgeAdapter; logger?: boolean; internalToken?: string } = {},
) {
  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : {
            redact: {
              paths: ["req.headers.authorization", "req.headers.cookie", "res.headers['set-cookie']", "*.password"],
              censor: "[REDACTED]",
            },
          },
    genReqId: (req) => (req.headers["x-correlation-id"] as string | undefined) ?? `cor_${randomUUID()}`,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate("prisma", opts.prisma ?? createPrisma());
  if (!opts.prisma) app.addHook("onClose", async (i) => i.prisma.$disconnect());
  await app.register(cookie);

  // docs/architecture.md §8.1: every error leaves in the same envelope.
  app.setErrorHandler((err, req, reply) => {
    const envelope = (code: ErrorEnvelope["error"]["code"], message: string, details?: Record<string, unknown>) =>
      ({ error: { code, message, correlationId: req.id, ...(details && { details }) } }) satisfies ErrorEnvelope;
    if (err instanceof AppError) return reply.status(err.status).send(envelope(err.code, err.message, err.details));
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.status(400).send(envelope("VALIDATION_ERROR", "Request validation failed.", { issues: err.validation }));
    }
    // Fastify's own request errors (empty or malformed JSON body, bad content type) are the caller's mistake, not ours.
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.status(400).send(envelope("VALIDATION_ERROR", (err as Error).message));
    }
    req.log.error(err);
    return reply.status(500).send(envelope("INTERNAL_ERROR", "Unexpected server error."));
  });
  app.setNotFoundHandler((req, reply) =>
    reply.status(404).send({ error: { code: "NOT_FOUND", message: `No route ${req.method} ${req.url}.`, correlationId: req.id } }),
  );

  await app.register(healthRoutes, { trueforge: opts.trueforge });
  await app.register(internalRoutes, { token: opts.internalToken, trueforge: opts.trueforge });
  await app.register(telemetryRoutes, { trueforge: opts.trueforge });
  await app.register(authRoutes);
  await app.register(agentRoutes, { trueforge: opts.trueforge });
  await app.register(consoleRoutes);
  await app.register(actionRoutes, { trueforge: opts.trueforge });
  return app;
}

export type App = Awaited<ReturnType<typeof buildServer>>;
