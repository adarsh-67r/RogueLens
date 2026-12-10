import { createTrueForgeAdapter, type TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import type { FastifyInstance } from "fastify";

export async function healthRoutes(app: FastifyInstance, opts: { trueforge?: TrueForgeAdapter }) {
  const trueforge = opts.trueforge ?? createTrueForgeAdapter();

  app.get("/api/health", async (_req, reply) => {
    const [db, tf] = await Promise.all([
      app.prisma.$queryRaw`SELECT 1`.then(() => "ok" as const, () => "down" as const),
      trueforge.healthCheck(),
    ]);
    const body = {
      status: db === "ok" && tf.reachable ? "ok" : "degraded",
      db,
      trueforge: { status: tf.reachable ? "ok" : "down", latencyMs: tf.latencyMs },
    };
    // The DB is required to serve anything; TrueForge being down only blocks new runs.
    return reply.status(db === "ok" ? 200 : 503).send(body);
  });
}
