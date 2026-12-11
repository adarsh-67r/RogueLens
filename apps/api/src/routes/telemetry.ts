import { evaluateGuard, sha256, sha256Json, type Prisma } from "@rogue-agent/db";
import { AppError, redact } from "@rogue-agent/shared";
import { createTrueForgeAdapter, type TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { runDriftDetection } from "../services/drift-detector";
import { autoInvestigate } from "../services/investigator";

const Tool = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);
const Id = z.string().min(1).max(100);
const Event = z.discriminatedUnion("type", [
  z.strictObject({ eventId: Id, type: z.literal("RUN_STARTED"), version: Id, task: z.string().min(1).max(2000) }),
  z.strictObject({ eventId: Id, type: z.enum(["TOOL_COMPLETED", "TOOL_FAILED", "TOOL_DENIED"]), tool: Tool, input: z.record(z.string(), z.unknown()), output: z.unknown().optional() }),
  z.strictObject({ eventId: Id, type: z.literal("RUN_COMPLETED") }),
]);
const json = (v: unknown) => v as Prisma.InputJsonValue;

/**
 * For agents RogueLens does not run. Authenticated by a per-agent key (only its hash is stored); the key decides which
 * agent is speaking, never the request body. Events are idempotent, so a client can safely resend.
 */
export async function telemetryRoutes(instance: FastifyInstance, opts: { trueforge?: TrueForgeAdapter }) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const db = app.prisma;

  async function caller(req: FastifyRequest) {
    const key = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    const config = key ? await db.agentConfiguration.findFirst({ where: { runtimeBinding: { path: ["keyHash"], equals: sha256(key) } } }) : null;
    if (!config) throw new AppError("AUTHENTICATION_REQUIRED", "Invalid agent key.");
    return { workspaceId: config.workspaceId, agentId: config.agentId };
  }

  app.post("/api/v1/guard/check", { schema: { body: z.strictObject({ tool: Tool }) } }, async (req) => {
    const who = await caller(req);
    return evaluateGuard(db, who, req.body.tool);
  });

  app.post("/api/v1/telemetry/events", { bodyLimit: 32_768, schema: { body: z.strictObject({ runId: Id, events: z.array(Event).min(1).max(50) }) } }, async (req) => {
    const who = await caller(req);
    const runKey = `telemetry:${who.agentId}:${req.body.runId}`;
    let run = await db.execution.findUnique({ where: { idempotencyKey: runKey } });
    let accepted = 0;
    let completed = false;
    for (const e of req.body.events) {
      if (!run) {
        if (e.type !== "RUN_STARTED") throw new AppError("VALIDATION_ERROR", "A run must begin with RUN_STARTED.");
        const version = await db.configVersion.findFirst({ where: { agentId: who.agentId, versionLabel: e.version } });
        if (!version) throw new AppError("VALIDATION_ERROR", `Unknown version ${e.version}.`);
        run = await db.execution.create({
          data: { ...who, configVersionId: version.id, businessPolicyId: version.businessPolicyId, taskId: req.body.runId, taskInput: String(redact(e.task)), idempotencyKey: runKey },
        });
      }
      const payload = redact(e);
      const eventKey = `telemetry:${who.agentId}:${e.eventId}`;
      const { count } = await db.executionEvent.createMany({
        skipDuplicates: true,
        data: [{
          ...who, executionId: run.id, configVersionId: run.configVersionId, source: "APPLICATION", sourceEventId: eventKey, idempotencyKey: eventKey,
          eventType: `telemetry.${e.type.toLowerCase()}`, sequence: await db.executionEvent.count({ where: { executionId: run.id } }),
          payloadHash: sha256Json(payload), redactedPayloadJson: json(payload), occurredAt: new Date(),
        }],
      });
      if (!count) continue; // already ingested
      accepted++;
      if ("tool" in e) {
        const guarded = await db.quarantineState.findFirst({ where: { agentId: who.agentId, toolName: e.tool } });
        await db.toolCall.create({
          data: {
            workspaceId: who.workspaceId, agentId: who.agentId, executionId: run.id, toolName: e.tool, toolSchemaVersion: "external",
            accessClass: guarded ? "GUARDED_WRITE" : "READ", redactedInputJson: json(redact(e.input)),
            ...(e.output !== undefined && { redactedOutputJson: json(redact(e.output)) }),
            resultStatus: e.type === "TOOL_COMPLETED" ? "SUCCESS" : e.type === "TOOL_DENIED" ? "DENIED" : "ERROR",
            guardDecision: !guarded ? "N_A" : e.type === "TOOL_DENIED" ? "BLOCK" : "ALLOW", completedAt: new Date(),
          },
        });
      }
      if (e.type === "RUN_COMPLETED") {
        await db.execution.update({ where: { id: run.id }, data: { status: "SUCCEEDED", completedAt: new Date() } });
        completed = true;
      }
    }
    const incident = completed ? await runDriftDetection(db, who.agentId, run!.configVersionId, { fromRuns: true }) : null;
    if (incident) void autoInvestigate(db, opts.trueforge ?? createTrueForgeAdapter(), incident.id).catch((err) => req.log.error(err, "auto investigation failed"));
    return { executionId: run!.id, accepted, incidentId: incident?.id ?? null };
  });
}
