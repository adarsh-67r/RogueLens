import { checkRecovery } from "../services/recovery";
import { executionCompleteness, LIVE_AGENT_SLUGS, TELEMETRY_AGENT_SLUG, resolveEvidence, verifyEvidence } from "@rogue-agent/db";
import { refundLimitCents } from "./internal";
import { buildPostmortem } from "../services/postmortem";
import { REPLAY_STALE_MS } from "@rogue-agent/replay";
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

  /** One line per monitored agent: the last 7 days of decisions, policy breaks, and whether anything needs a person. */
  async function fleetSummary(workspaceId: string, agents: { id: string; slug: string; name: string; configuration: { activeConfigVersion: { versionLabel: string } } | null }[]) {
    const since = new Date(Date.now() - 7 * 86_400_000);
    // One query per question for the whole workspace, not five per agent: each query is a round trip to the database.
    const [counts, open, resolved, controls] = await Promise.all([
      db.decision.groupBy({ by: ["agentId", "decisionType", "policyEligibility"], where: { workspaceId, decidedAt: { gte: since } }, _count: { _all: true } }),
      db.incident.findMany({ where: { workspaceId, status: { notIn: ["RESOLVED", "DISMISSED"] } }, orderBy: { createdAt: "desc" }, select: { agentId: true, id: true, status: true } }),
      db.incident.findMany({ where: { workspaceId, status: "RESOLVED" }, orderBy: { resolvedAt: "desc" }, select: { agentId: true, id: true, resolvedAt: true } }),
      db.quarantineState.findMany({ where: { workspaceId, state: { not: "ALLOW" } }, select: { agentId: true, toolName: true } }),
    ]);
    return agents.map((a) => {
      const mine = counts.filter((c) => c.agentId === a.id);
      const total = (rows: typeof mine) => rows.reduce((n, c) => n + c._count._all, 0);
      const openIncident = open.find((i) => i.agentId === a.id);
      const lastResolved = resolved.find((i) => i.agentId === a.id);
      return {
        id: a.id, slug: a.slug, name: a.name, live: (LIVE_AGENT_SLUGS as readonly string[]).includes(a.slug), connected: a.slug === TELEMETRY_AGENT_SLUG,
        version: a.configuration?.activeConfigVersion.versionLabel ?? null,
        decisions7d: total(mine),
        policyBreaks7d: total(mine.filter((c) => c.decisionType === "REFUND_APPROVED" && c.policyEligibility === "INELIGIBLE")),
        openIncident: openIncident ? { id: openIncident.id, status: openIncident.status } : null,
        frozenTools: controls.filter((q) => q.agentId === a.id).map((q) => q.toolName),
        lastResolved: lastResolved ? { id: lastResolved.id, resolvedAt: lastResolved.resolvedAt } : null,
      };
    });
  }

  app.get("/api/overview", async (req) => {
    const workspaceId = req.operator!.workspaceId;
    // The overview tells the live agent's story; the recorded fleet appears as a summary beside it.
    const live = await db.agent.findFirst({ where: { workspaceId, slug: LIVE_AGENT_SLUGS[0] }, select: { id: true } });
    const liveId = live?.id ?? "00000000-0000-0000-0000-000000000000";
    const [agents, controls, openIncidents, pendingApprovals, versions, recent, nextApproval] = await Promise.all([
      db.agent.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" }, include: { configuration: { include: { activeConfigVersion: { select: { id: true, versionLabel: true } } } } } }),
      db.quarantineState.findMany({ where: { workspaceId, agentId: liveId }, orderBy: { toolName: "asc" } }),
      db.incident.findMany({ where: { workspaceId, status: { notIn: ["RESOLVED", "DISMISSED"] } }, orderBy: { createdAt: "desc" }, take: 5 }),
      // An expired request can no longer be applied, so it is not waiting for anyone.
      db.approvalRequest.count({ where: { workspaceId, status: "PENDING", expiresAt: { gt: new Date() } } }),
      db.configVersion.findMany({ where: { workspaceId, agentId: liveId }, orderBy: { versionNumber: "asc" }, select: { id: true, versionLabel: true, releasedAt: true, releaseNotes: true } }),
      db.decision.findMany({
        where: { workspaceId, agentId: liveId }, orderBy: { decidedAt: "asc" },
        select: { id: true, decidedAt: true, decisionType: true, policyEligibility: true, configVersionId: true, executionId: true, execution: { select: { taskId: true } } },
      }),
      // The oldest waiting approval: what the console-wide alert names and links to.
      db.approvalRequest.findFirst({ where: { workspaceId, status: "PENDING", expiresAt: { gt: new Date() } }, orderBy: { createdAt: "asc" }, select: { id: true, incidentId: true, actionType: true, toolName: true } }),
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
    // The newest open incident's figures, so the status sentence can say what the freeze has stopped.
    const mine = openIncidents.find((x) => x.agentId === liveId);
    const top = mine
      ? await db.incident.findUnique({ where: { id: mine.id }, include: { approvals: true, blastRadius: { orderBy: { computedAt: "desc" }, take: 1 } } })
      : null;
    const outcome = top ? await incidentOutcome(top) : null;
    return { agents, controls, openIncidents, pendingApprovals, nextApproval, outcome, versions, decisionMix: mix, decisions, fleet: await fleetSummary(workspaceId, agents) };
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
        where: { agentId: agent.id }, orderBy: { startedAt: "desc" }, take: 80,
        include: {
          configVersion: { select: { versionLabel: true } },
          decisions: { select: { decisionType: true, policyEligibility: true, outcomes: { select: { outcomeState: true } } } },
          toolCalls: { select: { toolName: true, guardDecision: true } },
        },
      }),
      db.syntheticSupportCase.count({ where: { workspaceId } }),
    ]);
    return { agent, controls, executions, caseCount: cases, live: (LIVE_AGENT_SLUGS as readonly string[]).includes(agent.slug), connected: agent.slug === TELEMETRY_AGENT_SLUG };
  });

  app.get("/api/executions/:id", { schema: { params: Id } }, async (req) => {
    const execution = await db.execution.findFirst({
      where: { id: req.params.id, workspaceId: req.operator!.workspaceId },
      include: {
        agent: { select: { name: true } },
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
    const { slug } = await db.agent.findUniqueOrThrow({ where: { id: incident.agentId }, select: { slug: true } });
    const live = (LIVE_AGENT_SLUGS as readonly string[]).includes(slug);
    return { incident, controls, suspect, memory, outcome: await incidentOutcome(incident), recovery: await checkRecovery(db, incident), live, connected: slug === TELEMETRY_AGENT_SLUG };
  });

  /**
   * What RogueLens achieved on this incident, from stored rows only: how fast it was detected and contained,
   * money refunded in error, and refunds the freeze refused since.
   */
  async function incidentOutcome(incident: { agentId: string; suspectConfigVersionId: string | null; createdAt: Date; approvals: { actionType: string; status: string; toolName: string | null; executedAt: Date | null }[]; blastRadius: { exclusionsJson: unknown }[] }) {
    const firstBad = incident.suspectConfigVersionId
      ? await db.decision.findFirst({
          where: { agentId: incident.agentId, configVersionId: incident.suspectConfigVersionId, decisionType: "REFUND_APPROVED", policyEligibility: "INELIGIBLE" },
          orderBy: { decidedAt: "asc" }, select: { decidedAt: true },
        })
      : null;
    const freeze = incident.approvals
      .filter((a) => a.actionType === "QUARANTINE_TOOL" && a.status === "EXECUTED" && a.executedAt)
      .sort((a, b) => a.executedAt!.getTime() - b.executedAt!.getTime())[0];
    const containedAt = freeze?.executedAt ?? null;
    const blocked = containedAt
      ? await db.toolCall.findMany({
          where: { agentId: incident.agentId, toolName: freeze?.toolName ?? "issue_refund", guardDecision: "BLOCK", calledAt: { gte: containedAt } },
          select: { redactedInputJson: true },
        })
      : [];
    const refunded = (incident.blastRadius[0]?.exclusionsJson as { refundedIncorrectCents?: number } | undefined)?.refundedIncorrectCents;
    return {
      firstBadAt: firstBad?.decidedAt ?? null,
      detectedAt: incident.createdAt,
      containedAt,
      refundedInErrorCents: refunded ?? null,
      blockedAttempts: blocked.length,
      blockedCents: blocked.reduce((sum, c) => sum + (Number((c.redactedInputJson as { amountCents?: unknown } | null)?.amountCents) || 0), 0),
    };
  }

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
    return { replay, versions, context, source, running: !replay.resultClass && Date.now() - replay.createdAt.getTime() < REPLAY_STALE_MS };
  });

  /** One evidence ref, resolved to its record inside this workspace, with provenance and (for runs) completeness. */
  app.get("/api/evidence", { schema: { querystring: z.object({ ref: z.string().min(3).max(200) }) } }, async (req) => {
    const workspaceId = req.operator!.workspaceId;
    const evidence = await resolveEvidence(db, workspaceId, req.query.ref);
    if (!evidence) throw new AppError("NOT_FOUND", "No record in this workspace matches that evidence ref.");
    const completeness = evidence.kind === "execution" ? await executionCompleteness(db, workspaceId, evidence.recordId) : null;
    return { evidence, completeness };
  });

  /** Every ref an incident's report cited: still there, unchanged since it was cited, or not. */
  app.get("/api/incidents/:id/evidence", { schema: { params: Id } }, async (req) => {
    const incident = await db.incident.findFirst({ where: { id: req.params.id, workspaceId: req.operator!.workspaceId } });
    if (!incident) throw new AppError("NOT_FOUND", "Incident not found.");
    const checks = await verifyEvidence(db, incident);
    const count = (s: string) => checks.filter((c) => c.status === s).length;
    return { checks, verified: count("VERIFIED"), changed: count("CHANGED"), missing: count("MISSING") };
  });

  /** A blameless postmortem in markdown, from stored records only, as a download. */
  app.get("/api/incidents/:id/postmortem", { schema: { params: Id } }, async (req, reply) => {
    const incident = await db.incident.findFirst({
      where: { id: req.params.id, workspaceId: req.operator!.workspaceId },
      include: {
        agent: { select: { name: true } },
        investigations: { orderBy: { startedAt: "desc" } },
        approvals: { orderBy: { createdAt: "asc" } },
        blastRadius: { orderBy: { computedAt: "desc" }, take: 1 },
        replayCases: { orderBy: { createdAt: "desc" }, select: { resultClass: true, interventionSummary: true, createdAt: true } },
      },
    });
    if (!incident) throw notFound("Incident");
    const [suspect, controls, checks, fix] = await Promise.all([
      incident.suspectConfigVersionId ? db.configVersion.findUnique({ where: { id: incident.suspectConfigVersionId }, select: { versionLabel: true } }) : null,
      db.quarantineState.findMany({ where: { agentId: incident.agentId }, orderBy: { toolName: "asc" }, select: { toolName: true, state: true } }),
      verifyEvidence(db, incident),
      db.remediationCheck.findFirst({ where: { incidentId: incident.id, status: { not: "RUNNING" } }, orderBy: { createdAt: "desc" } }),
    ]);
    const candidate = fix ? await db.configVersion.findUnique({ where: { id: fix.candidateConfigVersionId }, select: { versionLabel: true } }) : null;
    const count = (s: string) => checks.filter((c) => c.status === s).length;
    const markdown = buildPostmortem({
      incident: { ...incident, investigations: incident.investigations.map((i) => ({ ...i, reportJson: i.reportJson as Parameters<typeof buildPostmortem>[0]["incident"]["investigations"][number]["reportJson"] })) },
      suspect, controls,
      outcome: await incidentOutcome(incident),
      evidence: { total: checks.length, verified: count("VERIFIED"), changed: count("CHANGED"), missing: count("MISSING") },
      fixCheck: fix && { status: fix.status, summary: fix.summary, candidateLabel: candidate?.versionLabel ?? null },
      generatedAt: new Date(),
    });
    return reply
      .header("content-type", "text/markdown; charset=utf-8")
      .header("content-disposition", `attachment; filename="postmortem-${incident.id.slice(0, 8)}.md"`)
      .send(markdown);
  });

  /** Fix checks for one incident, newest first, with the candidate version's label. */
  app.get("/api/incidents/:id/remediation-checks", { schema: { params: Id } }, async (req) => {
    const workspaceId = req.operator!.workspaceId;
    const incident = await db.incident.findFirst({ where: { id: req.params.id, workspaceId } });
    if (!incident) throw new AppError("NOT_FOUND", "Incident not found.");
    const checks = await db.remediationCheck.findMany({ where: { incidentId: incident.id, workspaceId }, orderBy: { createdAt: "desc" }, take: 5 });
    const labels = new Map((await db.configVersion.findMany({ where: { id: { in: checks.map((c) => c.candidateConfigVersionId) } }, select: { id: true, versionLabel: true } })).map((v) => [v.id, v.versionLabel]));
    return { items: checks.map((c) => ({ ...c, candidateLabel: labels.get(c.candidateConfigVersionId) ?? null })) };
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
      include: { agent: { select: { id: true, name: true } }, configVersion: { select: { versionLabel: true } } },
    });
    return {
      demoMode: process.env.DEMO_MODE === "true",
      mcp,
      models: { agent: process.env.GROQ_MODEL_ID ?? "openai/gpt-oss-20b", investigator: process.env.GROQ_INVESTIGATOR_MODEL_ID ?? "openai/gpt-oss-120b" },
      baselines,
      refundBreakerInr: refundLimitCents() / 100,
    };
  });

  app.get("/api/approvals", async (req) => {
    const workspaceId = req.operator!.workspaceId;
    const items = await db.approvalRequest.findMany({
      where: { workspaceId }, orderBy: { createdAt: "desc" }, take: 50,
      include: { incident: { select: { id: true, triggerSignal: true, severity: true } } },
    });
    // A rollback targets a config version by id; send its label so the operator approves a named version.
    const targetIds = items.filter((a) => a.actionType === "SWITCH_CONFIG_VERSION").map((a) => a.targetState);
    const versions = targetIds.length
      ? await db.configVersion.findMany({ where: { workspaceId, id: { in: targetIds } }, select: { id: true, versionLabel: true } })
      : [];
    return { items, versions, controls: await db.quarantineState.findMany({ where: { workspaceId } }) };
  });

  app.get("/api/audit-events", async (req) => ({
    items: await db.auditEvent.findMany({ where: { workspaceId: req.operator!.workspaceId }, orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 100 }),
  }));
}
