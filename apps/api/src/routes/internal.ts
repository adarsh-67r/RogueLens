import { timingSafeEqual } from "node:crypto";
import { evaluateGuard } from "@rogue-agent/db";
import { AppError } from "@rogue-agent/shared";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { createApproval } from "../services/investigator";

function bearerMatches(header: string | undefined, token: string) {
  const given = Buffer.from(header?.replace(/^Bearer\s+/i, "") ?? "");
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Service-to-service routes, not for the console: authenticated by MCP_INTERNAL_TOKEN, never by a session cookie.
 * The MCP server asks here before every guarded write (docs/architecture.md §7.4).
 */
export async function internalRoutes(instance: FastifyInstance, opts: { token?: string }) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const token = opts.token ?? process.env.MCP_INTERNAL_TOKEN;

  app.post(
    "/internal/guard/evaluate",
    { schema: { body: z.object({ workspaceId: z.uuid(), agentId: z.uuid(), executionId: z.uuid().nullish(), toolName: z.enum(["issue_refund", "escalate_case"]) }) } },
    async (req) => {
      if (!token || token.length < 16 || !bearerMatches(req.headers.authorization, token)) throw new AppError("AUTHENTICATION_REQUIRED", "Invalid internal token.");
      const { workspaceId, agentId, toolName } = req.body;
      const outcome = await evaluateGuard(app.prisma, { workspaceId, agentId }, toolName);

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
