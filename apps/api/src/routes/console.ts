import { AppError } from "@rogue-agent/shared";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../plugins/require-auth";

const Id = z.object({ id: z.uuid() });
const notFound = (what: string) => new AppError("NOT_FOUND", `${what} not found.`);

/** Read-only views for the operator console. Every query is scoped to the operator's workspace. */
export async function consoleRoutes(instance: FastifyInstance) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  app.addHook("preHandler", requireAuth);
  const db = app.prisma;

  app.get("/api/overview", async (req) => {
    const workspaceId = req.operator!.workspaceId;
    const [agents, controls, openIncidents, pendingApprovals, versions, recent] = await Promise.all([
      db.agent.findMany({ where: { workspaceId }, include: { configuration: { include: { activeConfigVersion: { select: { id: true, versionLabel: true } } } } } }),
      db.quarantineState.findMany({ where: { workspaceId }, orderBy: { toolName: "asc" } }),
      db.incident.findMany({ where: { workspaceId, status: { notIn: ["RESOLVED", "DISMISSED"] } }, orderBy: { createdAt: "desc" }, take: 5 }),
      db.approvalRequest.count({ where: { workspaceId, status: "PENDING" } }),
      db.configVersion.findMany({ where: { workspaceId }, orderBy: { versionNumber: "asc" }, select: { id: true, versionLabel: true, releasedAt: true, releaseNotes: true } }),
      db.decision.findMany({
        where: { workspaceId }, orderBy: { decidedAt: "asc" },
        select: { id: true, decidedAt: true, decisionType: true, policyEligibility: true, configVersionId: true, executionId: true, execution: { select: { taskId: true } } },
      }),
    ]);
    // Per-version decision mix: the drift the detector sees, straight from recorded decisions.
    const mix = versions.map((v) => {
      const ds = recent.filter((d) => d.configVersionId === v.id);
      const count = (t: string) => ds.filter((d) => d.decisionType === t).length;
      return {
        versionId: v.id, versionLabel: v.versionLabel, decisions: ds.length,
        refunds: count("REFUND_APPROVED"), denials: count("REFUND_DENIED"), escalations: count("ESCALATED"),
        ineligibleRefunds: ds.filter((d) => d.decisionType === "REFUND_APPROVED" && d.policyEligibility === "INELIGIBLE").length,
      };
    });
    // The ledger on the overview: the latest 80 decisions, oldest first, each linkable to its execution.
    const decisions = recent.slice(-80).map(({ execution, ...d }) => ({ ...d, taskId: execution.taskId }));
    return { agents, controls, openIncidents, pendingApprovals, versions, decisionMix: mix, decisions };
  });

  app.get("/api/agents/:id", { schema: { params: Id } }, async (req) => {
    const workspaceId = req.operator!.workspaceId;
    const agent = await db.agent.findFirst({
      where: { id: req.params.id, workspaceId },
      include: {
        configuration: { include: { activeConfigVersion: true } },
        configVersions: { orderBy: { versionNumber: "asc" }, include: { businessPolicy: { select: { versionLabel: true, rulesJson: true } } } },
      },
    });
    if (!agent) throw notFound("Agent");
    const [controls, executions, cases] = await Promise.all([
      db.quarantineState.findMany({ where: { agentId: agent.id }, orderBy: { toolName: "asc" } }),
      db.execution.findMany({
        where: { agentId: agent.id }, orderBy: { startedAt: "desc" }, take: 40,
        include: {
          configVersion: { select: { versionLabel: true } },
          decisions: { select: { decisionType: true, policyEligibility: true, outcomes: { select: { outcomeState: true } } } },
          toolCalls: { select: { toolName: true, guardDecision: true } },
        },
      }),
      db.syntheticSupportCase.count({ where: { workspaceId } }),
    ]);
    return { agent, controls, executions, caseCount: cases };
  });

  app.get("/api/executions/:id", { schema: { params: Id } }, async (req) => {
    const execution = await db.execution.findFirst({
      where: { id: req.params.id, workspaceId: req.operator!.workspaceId },
      include: {
        configVersion: { select: { id: true, versionLabel: true, promptHash: true, modelId: true } },
        events: { orderBy: { sequence: "asc" }, select: { id: true, eventType: true, sequence: true, occurredAt: true, payloadHash: true, redactedPayloadJson: true } },
        toolCalls: { orderBy: { calledAt: "asc" } },
        decisions: { include: { outcomes: true } },
      },
    });
    if (!execution) throw notFound("Execution");
    const supportCase = await db.syntheticSupportCase.findFirst({ where: { id: execution.taskId } });
    const [order, customer, truth] = supportCase
      ? await Promise.all([
          db.syntheticOrder.findFirst({ where: { id: supportCase.orderId } }),
          db.syntheticCustomer.findFirst({ where: { id: supportCase.customerId } }),
          db.syntheticCaseFixture.findUnique({ where: { caseId: supportCase.id } }),
        ])
      : [null, null, null];
    return { execution, supportCase, order, customer, truth };
  });

  app.get("/api/incidents", async (req) => ({
    items: await db.incident.findMany({
      where: { workspaceId: req.operator!.workspaceId }, orderBy: { createdAt: "desc" },
      include: { agent: { select: { name: true } } },
    }),
  }));

  app.get("/api/incidents/:id", { schema: { params: Id } }, async (req) => {
    const incident = await db.incident.findFirst({
      where: { id: req.params.id, workspaceId: req.operator!.workspaceId },
      include: {
        agent: { select: { id: true, name: true } },
        investigations: { orderBy: { startedAt: "desc" }, include: { steps: { orderBy: { specialistRole: "asc" } } } },
        approvals: { orderBy: { createdAt: "desc" } },
        blastRadius: { orderBy: { computedAt: "desc" }, take: 1 },
        replayCases: { orderBy: { createdAt: "desc" }, select: { id: true, resultClass: true, sourceExecutionId: true, interventionSummary: true, createdAt: true } },
      },
    });
    if (!incident) throw notFound("Incident");
    const [controls, suspect, memory] = await Promise.all([
      db.quarantineState.findMany({ where: { agentId: incident.agentId }, orderBy: { toolName: "asc" } }),
      incident.suspectConfigVersionId ? db.configVersion.findUnique({ where: { id: incident.suspectConfigVersionId }, select: { id: true, versionLabel: true, versionNumber: true } }) : null,
      db.historicalIncidentMemory.findMany({ where: { workspaceId: incident.workspaceId, incidentId: { not: incident.id } }, take: 3, orderBy: { createdAt: "desc" } }),
    ]);
    return { incident, controls, suspect, memory };
  });

  /** One replay: both versions' trials side by side, with the snapshot it ran on and its caveats. */
  app.get("/api/replays/:id", { schema: { params: Id } }, async (req) => {
    const replay = await db.replayCase.findFirst({
      where: { id: req.params.id, workspaceId: req.operator!.workspaceId },
      include: { runs: { orderBy: [{ trialNumber: "asc" }, { executedAt: "asc" }] } },
    });
    if (!replay) throw notFound("Replay");
    const [versions, context, source] = await Promise.all([
      db.configVersion.findMany({ where: { id: { in: [replay.baselineConfigVersionId, replay.variantConfigVersionId] } }, select: { id: true, versionLabel: true, versionNumber: true } }),
      db.capturedDecisionContext.findUnique({ where: { id: replay.contextId }, select: { id: true, snapshotHash: true, isComplete: true, missingFields: true, capturedAt: true, taskInputSnapshot: true } }),
      db.execution.findUnique({ where: { id: replay.sourceExecutionId }, select: { id: true, taskId: true, startedAt: true, decisions: { select: { decisionType: true } } } }),
    ]);
    return { replay, versions, context, source, running: !replay.resultClass };
  });

  /** Detector thresholds, models and runtime reachability. Secrets never leave the server. */
  app.get("/api/settings", async (req) => {
    const workspaceId = req.operator!.workspaceId;
    const mcpUrl = new URL(process.env.MCP_SERVER_URL ?? "http://localhost:4100/mcp");
    mcpUrl.hostname = "127.0.0.1";
    // Any HTTP answer (401 without the bearer) means the server is up.
    const mcp = await fetch(mcpUrl, { method: "POST", signal: AbortSignal.timeout(2000) }).then(() => "ok" as const, () => "down" as const);
    const baselines = await db.behaviouralBaseline.findMany({
      where: { workspaceId }, orderBy: { validFrom: "desc" },
      include: { agent: { select: { name: true } }, configVersion: { select: { versionLabel: true } } },
    });
    return {
      demoMode: process.env.DEMO_MODE === "true",
      mcp,
      models: { agent: process.env.GROQ_MODEL_ID ?? "openai/gpt-oss-20b", investigator: process.env.GROQ_INVESTIGATOR_MODEL_ID ?? "openai/gpt-oss-120b" },
      baselines,
    };
  });

  app.get("/api/approvals", async (req) => ({
    items: await db.approvalRequest.findMany({
      where: { workspaceId: req.operator!.workspaceId }, orderBy: { createdAt: "desc" }, take: 50,
      include: { incident: { select: { id: true, triggerSignal: true, severity: true } } },
    }),
    controls: await db.quarantineState.findMany({ where: { workspaceId: req.operator!.workspaceId } }),
  }));

  app.get("/api/audit-events", async (req) => ({
    items: await db.auditEvent.findMany({ where: { workspaceId: req.operator!.workspaceId }, orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 100 }),
  }));
}
