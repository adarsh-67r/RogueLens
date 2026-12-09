import { createTrueForgeAdapter, type TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { AppError } from "@rogue-agent/shared";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../plugins/require-auth";
import { startRefundExecution } from "../services/refund-runner";

const AgentParams = z.object({ agentId: z.uuid() });

export async function agentRoutes(instance: FastifyInstance, opts: { trueforge?: TrueForgeAdapter }) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const trueforge = opts.trueforge ?? createTrueForgeAdapter();
  app.addHook("preHandler", requireAuth);

  const loadAgent = async (agentId: string, workspaceId: string) => {
    const agent = await app.prisma.agent.findFirst({ where: { id: agentId, workspaceId } });
    if (!agent) throw new AppError("NOT_FOUND", `Agent ${agentId} not found.`);
    return agent;
  };

  // Demo control: simulates a release by switching which config version the agent runs.
  // shortcut: applies directly; Phase 9 routes SWITCH_CONFIG_VERSION through ApprovalRequest + AuditEvent.
  app.post(
    "/api/agents/:agentId/active-config",
    { schema: { params: AgentParams, body: z.object({ configVersionId: z.uuid(), reason: z.string().min(1).max(500) }) } },
    async (req) => {
      const { workspaceId } = req.operator!;
      await loadAgent(req.params.agentId, workspaceId);
      const cv = await app.prisma.configVersion.findFirst({
        where: { id: req.body.configVersionId, agentId: req.params.agentId, workspaceId },
      });
      if (!cv) throw new AppError("NOT_FOUND", "Config version not found for this agent.");
      const activeConfig = await app.prisma.agentConfiguration.update({
        where: { agentId: req.params.agentId },
        data: { activeConfigVersionId: cv.id },
      });
      return { activeConfig };
    },
  );

  app.post(
    "/api/agents/:agentId/executions",
    {
      schema: {
        params: AgentParams,
        body: z.object({ syntheticCaseId: z.string().min(1).max(64), idempotencyKey: z.string().min(8).max(128) }),
      },
    },
    async (req, reply) => {
      const { workspaceId, id: operatorId } = req.operator!;
      await loadAgent(req.params.agentId, workspaceId);
      const run = await startRefundExecution(app.prisma, trueforge, {
        agentId: req.params.agentId,
        workspaceId,
        caseId: req.body.syntheticCaseId,
        idempotencyKey: req.body.idempotencyKey,
        initiatingActorId: operatorId,
      });
      run.done.catch((err) => req.log.error(err, "execution failed"));
      return reply.status(202).send({ executionId: run.executionId, status: run.status, correlationId: req.id });
    },
  );
}
