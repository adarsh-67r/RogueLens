import { timingSafeEqual } from "node:crypto";
import { appendAudit, evaluateGuard } from "@rogue-agent/db";
import { createTrueForgeAdapter, type TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { AppError } from "@rogue-agent/shared";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { openSpendIncident } from "../services/drift-detector";
import { autoInvestigate, createApproval } from "../services/investigator";

/** Refunds per 10 minutes, per agent, before issue_refund needs approval. Set above anything the demo issues (about INR 26,000). */
export const refundLimitCents = () => Number(process.env.REFUND_BREAKER_INR ?? 50_000) * 100;

function bearerMatches(header: string | undefined, token: string) {
  const given = Buffer.from(header?.replace(/^Bearer\s+/i, "") ?? "");
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Service-to-service routes, not for the console: authenticated by MCP_INTERNAL_TOKEN, never by a session cookie.
 * The MCP server asks here before every guarded write (docs/architecture.md §7.4).
 */
export async function internalRoutes(instance: FastifyInstance, opts: { token?: string; trueforge?: TrueForgeAdapter }) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const token = opts.token ?? process.env.MCP_INTERNAL_TOKEN;

  app.post(
    "/internal/guard/evaluate",
    { schema: { body: z.object({ workspaceId: z.uuid(), agentId: z.uuid(), executionId: z.uuid().nullish(), toolName: z.enum(["issue_refund", "escalate_case"]) }) } },
    async (req) => {
      if (!token || token.length < 16 || !bearerMatches(req.headers.authorization, token)) throw new AppError("AUTHENTICATION_REQUIRED", "Invalid internal token.");
      const { workspaceId, agentId, toolName } = req.body;
      const outcome = await evaluateGuard(app.prisma, { workspaceId, agentId }, toolName, { refundLimitCents: refundLimitCents() });

      // The spend breaker just tripped: answer now (the state is already REQUIRE_APPROVAL), then record it, open the
      // incident with its bound unfreeze approval, and start the investigation.
      if (!outcome.allow && outcome.breaker?.tripped) {
        const breaker = outcome.breaker;
        void (async () => {
          await appendAudit(app.prisma, {
            workspaceId, actorType: "SYSTEM", actorId: "spend-breaker", action: "SPEND_BREAKER_TRIPPED",
            resourceType: "QuarantineState", resourceId: breaker.stateId, before: { state: "ALLOW" },
            after: { state: "REQUIRE_APPROVAL", totalCents: breaker.totalCents, limitCents: breaker.limitCents },
            evidenceRefs: [`quarantine:${agentId}:${toolName}`],
          });
          const incident = await openSpendIncident(app.prisma, { workspaceId, agentId }, breaker);
          const state = await app.prisma.quarantineState.findFirstOrThrow({ where: { workspaceId, agentId, toolName } });
          await createApproval(app.prisma, {
            incident, toolName, reason: `${toolName} passed the spend limit (${state.reason ?? "see audit log"}).`, actionType: "RESTORE_TOOL", targetState: "ALLOW",
            idempotencyKey: `guard:${agentId}:${toolName}:v${state.version}`, requestedBy: "spend-breaker",
          });
          await autoInvestigate(app.prisma, opts.trueforge ?? createTrueForgeAdapter(), incident.id);
        })().catch((err) => req.log.error(err, "spend breaker follow-up failed"));
        return outcome;
      }

      // REQUIRE_APPROVAL: the blocked write leaves a bound approval for the operator, once per control version.
      if (!outcome.allow && outcome.result.code === "APPROVAL_REQUIRED") {
        const [state, incident] = await Promise.all([
          app.prisma.quarantineState.findFirst({ where: { workspaceId, agentId, toolName } }),
          app.prisma.incident.findFirst({ where: { workspaceId, agentId, status: { notIn: ["RESOLVED", "DISMISSED"] } }, orderBy: { createdAt: "desc" } }),
        ]);
        if (state && incident) {
          const approval = await createApproval(app.prisma, {
            incident, toolName, reason: `${toolName} was attempted while it requires approval.`, actionType: "RESTORE_TOOL", targetState: "ALLOW",
            idempotencyKey: `guard:${agentId}:${toolName}:v${state.version}`, requestedBy: "guard",
          });
          outcome.result.evidenceRefs.push(`approval:${approval.id}`);
        }
      }
      return outcome;
    },
  );
}
