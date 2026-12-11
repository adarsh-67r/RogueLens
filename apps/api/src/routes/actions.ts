import { randomUUID } from "node:crypto";
import { appendAudit, approvalPayloadHash, executeApprovedQuarantine, resetDemo, type Prisma } from "@rogue-agent/db";
import { createReplayCase, EXPERIMENTS, runRemediationCheck, runReplayTrials, startRemediationCheck } from "@rogue-agent/replay";
import { AppError } from "@rogue-agent/shared";
import { createTrueForgeAdapter, type TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../plugins/require-auth";
import { createApproval, registerInvestigatorRuntime, resumeAfterDecision, startInvestigation } from "../services/investigator";
import { learnBaseline } from "../services/baselines";
import { registerBusinessMcp, startRefundExecution } from "../services/refund-runner";

const Id = z.object({ id: z.uuid() });
type Runtime = Parameters<typeof resumeAfterDecision>[2];

export async function actionRoutes(instance: FastifyInstance, opts: { trueforge?: TrueForgeAdapter }) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const tf = opts.trueforge ?? createTrueForgeAdapter();
  const db = app.prisma;
  app.addHook("preHandler", requireAuth);
  let runtimeReady: Promise<void> | null = null;
  // Registration is idempotent; retried on the next request if TrueForge was down.
  const ensureRuntime = () => (runtimeReady ??= Promise.all([registerBusinessMcp(), registerInvestigatorRuntime()]).then(() => undefined).catch((err) => {
    runtimeReady = null;
    throw new AppError("UPSTREAM_RUNTIME_ERROR", `TrueForge setup failed: ${err instanceof Error ? err.message : String(err)}`);
  }));
  const batches = new Map<string, { total: number; done: number; failed: number }>();

  /** Runs N not-yet-run cases under the active version, mixing eligible / ineligible / ambiguous ones. */
  app.post("/api/agents/:id/batch", { schema: { params: Id, body: z.object({ count: z.int().min(1).max(20) }) } }, async (req, reply) => {
    const { workspaceId, id: operatorId } = req.operator!;
    if ((batches.get(req.params.id)?.done ?? 0) < (batches.get(req.params.id)?.total ?? 0)) throw new AppError("IDEMPOTENCY_CONFLICT", "A batch is already running for this agent.");
    const config = await db.agentConfiguration.findFirst({ where: { agentId: req.params.id, workspaceId } });
    if (!config) throw new AppError("NOT_FOUND", "Agent not found.");
    await ensureRuntime();
    // A run that failed (e.g. model rate limit) produced no decision, so its case can be run again.
    const ran = new Set((await db.execution.findMany({ where: { agentId: req.params.id, configVersionId: config.activeConfigVersionId, status: { notIn: ["FAILED", "CANCELLED"] } }, select: { taskId: true } })).map((e) => e.taskId));
    const truth = await db.syntheticCaseFixture.findMany({ orderBy: { caseId: "asc" } });
    const groups = ["ELIGIBLE", "INELIGIBLE", "AMBIGUOUS"].map((g) => truth.filter((t) => t.policyEligibility === g && !ran.has(t.caseId)));
    const picked: string[] = [];
    for (let i = 0; picked.length < req.body.count && groups.some((g) => g.length > i); i++) {
      for (const g of groups) if (g[i] && picked.length < req.body.count) picked.push(g[i].caseId);
    }
    if (!picked.length) throw new AppError("NOT_FOUND", "Every case has already run under this version. Reset the demo to run again.");
    const state = { total: picked.length, done: 0, failed: 0 };
    batches.set(req.params.id, state);
    void (async () => {
      for (const caseId of picked) {
        try {
          const run = await startRefundExecution(db, tf, { agentId: req.params.id, workspaceId, caseId, idempotencyKey: `batch:${randomUUID()}`, initiatingActorId: operatorId });
          await run.done;
        } catch (err) {
          state.failed++;
          req.log.error(err, "batch case failed");
        }
        state.done++;
      }
    })();
    return reply.status(202).send({ cases: picked });
  });

  app.get("/api/agents/:id/batch", { schema: { params: Id } }, async (req) => ({ batch: batches.get(req.params.id) ?? null }));

  app.post("/api/incidents/:id/investigations", { schema: { params: Id } }, async (req, reply) => {
    const incident = await db.incident.findFirst({ where: { id: req.params.id, workspaceId: req.operator!.workspaceId } });
    if (!incident) throw new AppError("NOT_FOUND", "Incident not found.");
    // TrueForge down is not fatal: the investigator falls back to specialist evidence (recorded as such).
    await ensureRuntime().catch((err) => req.log.warn(err, "investigator runtime unavailable"));
    const inv = await startInvestigation(db, tf, incident.id, req.operator!.id);
    return reply.status(202).send({ investigationId: inv.id, status: inv.status });
  });

  /** Counterfactual replay of one bad decision: suspect version vs the one before, K trials each, write tools absent. */
  app.post(
    "/api/incidents/:id/replays",
    {
      schema: {
        params: Id,
        body: z.object({ sourceExecutionId: z.uuid().optional(), trials: z.int().min(1).max(5).default(3), experiment: z.enum(EXPERIMENTS).default("VERSION_SWAP") })
          .default({ trials: 3, experiment: "VERSION_SWAP" }),
      },
    },
    async (req, reply) => {
      const rc = await createReplayCase(db, {
        incidentId: req.params.id, workspaceId: req.operator!.workspaceId, actorId: req.operator!.id, sourceExecutionId: req.body.sourceExecutionId, experiment: req.body.experiment,
      });
      if (!rc.resultClass) {
        // Close the case if TrueForge is down, or it would look "running" and block the next replay.
        await ensureRuntime().catch(async (err) => {
          await db.replayCase.update({ where: { id: rc.id }, data: { resultClass: "FAILED", confidenceNote: "TrueForge was unavailable, so no trials ran." } });
          throw err;
        });
        void runReplayTrials(db, tf, rc.id, req.body.trials).catch((err) => req.log.error(err, "replay trials failed"));
      }
      return reply.status(202).send({ replayId: rc.id, resultClass: rc.resultClass });
    },
  );

  /** Learns a baseline from one clean version's own runs (default: the active one). Adds a row; never edits one. */
  app.post(
    "/api/agents/:id/baselines",
    { schema: { params: Id, body: z.object({ configVersionId: z.uuid().optional() }).default({}) } },
    async (req, reply) => {
      const { workspaceId, id: actorId } = req.operator!;
      const config = await db.agentConfiguration.findFirst({ where: { agentId: req.params.id, workspaceId } });
      if (!config) throw new AppError("NOT_FOUND", "Agent not found.");
      const baseline = await learnBaseline(db, { agentId: req.params.id, workspaceId, actorId, configVersionId: req.body.configVersionId ?? config.activeConfigVersionId });
      return reply.status(201).send({ baselineId: baseline.id });
    },
  );

  /** Fix check: replays a candidate version on past wrong and past correct decisions. Advisory: approves nothing. */
  app.post(
    "/api/incidents/:id/remediation-checks",
    { schema: { params: Id, body: z.object({ candidateConfigVersionId: z.uuid().optional() }).default({}) } },
    async (req, reply) => {
      const check = await startRemediationCheck(db, {
        incidentId: req.params.id, workspaceId: req.operator!.workspaceId, actorId: req.operator!.id, candidateConfigVersionId: req.body.candidateConfigVersionId,
      });
      // TrueForge down is not fatal: each trial then fails and the check reports INCONCLUSIVE.
      await ensureRuntime().catch((err) => req.log.warn(err, "replay runtime unavailable"));
      void runRemediationCheck(db, tf, check.id).catch((err) => req.log.error(err, "remediation check failed"));
      return reply.status(202).send({ checkId: check.id, status: check.status });
    },
  );

  /** Operator-proposed irreversible changes: unfreeze a tool, or roll the agent back to another version. */
  app.post(
    "/api/incidents/:id/approvals",
    { schema: { params: Id, body: z.discriminatedUnion("actionType", [
      z.object({ actionType: z.literal("RESTORE_TOOL"), toolName: z.string().min(1).max(64), reason: z.string().min(3).max(500) }),
      z.object({ actionType: z.literal("SWITCH_CONFIG_VERSION"), targetConfigVersionId: z.uuid(), reason: z.string().min(3).max(500) }),
    ]) } },
    async (req, reply) => {
      const incident = await db.incident.findFirst({ where: { id: req.params.id, workspaceId: req.operator!.workspaceId } });
      if (!incident) throw new AppError("NOT_FOUND", "Incident not found.");
      const b = req.body;
      if (b.actionType === "SWITCH_CONFIG_VERSION" && !(await db.configVersion.findFirst({ where: { id: b.targetConfigVersionId, agentId: incident.agentId, workspaceId: incident.workspaceId } }))) {
        throw new AppError("NOT_FOUND", "That version does not belong to this incident's agent.");
      }
      if (b.actionType === "RESTORE_TOOL" && !(await db.quarantineState.findFirst({ where: { agentId: incident.agentId, workspaceId: incident.workspaceId, toolName: b.toolName } }))) {
        throw new AppError("NOT_FOUND", "That tool has no control on this incident's agent.");
      }
      const approval = b.actionType === "RESTORE_TOOL"
        ? await createApproval(db, { incident, toolName: b.toolName, reason: b.reason, actionType: "RESTORE_TOOL", targetState: "ALLOW", idempotencyKey: `op:${randomUUID()}`, requestedBy: req.operator!.email })
        : await createApproval(db, { incident, toolName: null, reason: b.reason, actionType: "SWITCH_CONFIG_VERSION", targetState: b.targetConfigVersionId, extraPayload: { targetConfigVersionId: b.targetConfigVersionId }, idempotencyKey: `op:${randomUUID()}`, requestedBy: req.operator!.email });
      return reply.status(201).send({ approval });
    },
  );

  app.post(
    "/api/approvals/:id/decision",
    { schema: { params: Id, body: z.object({ decision: z.enum(["APPROVE", "REJECT"]), rationale: z.string().min(3).max(1000), expectedControlVersion: z.int() }) } },
    async (req) => {
      const operator = req.operator!;
      const approval = await db.approvalRequest.findFirst({ where: { id: req.params.id, workspaceId: operator.workspaceId } });
      if (!approval) throw new AppError("NOT_FOUND", "Approval not found.");
      if (approval.status !== "PENDING") throw new AppError("IDEMPOTENCY_CONFLICT", `Approval is already ${approval.status}.`);
      if (approval.expiresAt < new Date()) {
        await db.approvalRequest.update({ where: { id: approval.id }, data: { status: "EXPIRED" } });
        throw new AppError("APPROVAL_EXPIRED", "This approval expired. Nothing was changed.");
      }
      if (approval.expectedControlVersion !== req.body.expectedControlVersion) throw new AppError("CONTROL_VERSION_CONFLICT", "You approved a different version of this request. Reload and review it again.");
      if (approvalPayloadHash(approval) !== approval.payloadHash) throw new AppError("VALIDATION_ERROR", "Approval payload does not match its hash.");

      const approved = req.body.decision === "APPROVE";
      // Conditional write: of two simultaneous decisions only one still finds it PENDING.
      const won = await db.approvalRequest.updateMany({
        where: { id: approval.id, status: "PENDING" },
        data: { status: approved ? "APPROVED" : "REJECTED", decidedByOperatorId: operator.id, decisionRationale: req.body.rationale, decidedAt: new Date() },
      });
      if (!won.count) throw new AppError("IDEMPOTENCY_CONFLICT", "Another decision on this approval was recorded first.");
      const decided = await db.approvalRequest.findUniqueOrThrow({ where: { id: approval.id } });
      const audit = await appendAudit(db, {
        workspaceId: operator.workspaceId, actorType: "OPERATOR", actorId: operator.id, action: approved ? "APPROVAL_APPROVED" : "APPROVAL_REJECTED",
        resourceType: "ApprovalRequest", resourceId: approval.id, after: { status: decided.status, rationale: req.body.rationale }, evidenceRefs: [`incident:${approval.incidentId}`],
      });
      if (!approved) await settleIncident(db, approval.incidentId);

      const runtime = (approval.payloadJson as { runtime?: Runtime }).runtime;
      if (runtime) {
        // The investigator's TrueForge turn is paused on this call: answer it. On approve, its
        // quarantine_tool runs and applies the freeze; on reject, the tool never runs.
        await resumeAfterDecision(db, tf, runtime, approved, req.body.rationale);
        return { approval: decided, auditEventId: audit.id, applied: approved ? "PENDING_RUNTIME" : "NONE" };
      }
      if (!approved) return { approval: decided, auditEventId: audit.id, applied: "NONE" };
      return { approval: decided, auditEventId: audit.id, applied: await applyDirect(approval.id, operator.id) };
    },
  );

  /** Takes an incident out of AWAITING_APPROVAL. One already resolved by a rollback stays resolved. */
  async function settleIncident(client: Prisma.TransactionClient, id: string) {
    const { resolvedAt } = await client.incident.findUniqueOrThrow({ where: { id } });
    await client.incident.update({ where: { id }, data: { status: resolvedAt ? "RESOLVED" : "OPEN" } });
  }

  /** Approved actions with no paused agent turn behind them (operator-proposed, or investigator fallback). */
  async function applyDirect(approvalId: string, actorId: string) {
    const a = await db.approvalRequest.findUniqueOrThrow({ where: { id: approvalId } });
    if (a.actionType === "QUARANTINE_TOOL") {
      const r = await executeApprovedQuarantine(db, { workspaceId: a.workspaceId, agentId: a.agentId, incidentId: a.incidentId, toolName: a.toolName!, actorId });
      if (r.status !== "EXECUTED") throw new AppError(r.code === "CONTROL_VERSION_CONFLICT" ? "CONTROL_VERSION_CONFLICT" : "APPROVAL_EXPIRED", r.message);
      return "EXECUTED";
    }
    return db.$transaction(async (tx: Prisma.TransactionClient) => {
      if (a.actionType === "RESTORE_TOOL") {
        const updated = await tx.quarantineState.updateMany({
          where: { workspaceId: a.workspaceId, agentId: a.agentId, toolName: a.toolName!, version: a.expectedControlVersion },
          data: { state: "ALLOW", version: { increment: 1 }, approvedByOperatorId: actorId, reason: a.decisionRationale, effectiveAt: new Date() },
        });
        if (!updated.count) throw new AppError("CONTROL_VERSION_CONFLICT", "Control state changed after approval; request a fresh approval.");
        await settleIncident(tx, a.incidentId);
      } else {
        const target = (a.payloadJson as { targetConfigVersionId: string }).targetConfigVersionId;
        await tx.agentConfiguration.update({ where: { agentId: a.agentId }, data: { activeConfigVersionId: target } });
        await tx.incident.update({ where: { id: a.incidentId }, data: { status: "RESOLVED", resolvedAt: new Date() } });
      }
      await tx.approvalRequest.update({ where: { id: a.id }, data: { status: "EXECUTED", executedAt: new Date() } });
      await appendAudit(tx, { workspaceId: a.workspaceId, actorType: "OPERATOR", actorId, action: `${a.actionType}_EXECUTED`, resourceType: a.actionType === "RESTORE_TOOL" ? "QuarantineState" : "AgentConfiguration", resourceId: a.agentId, after: { targetState: a.targetState }, evidenceRefs: [`approval:${a.id}`] });
      return "EXECUTED";
    });
  }

  app.post("/api/demo/reset", async (req) => {
    if (process.env.DEMO_MODE !== "true") throw new AppError("AUTHORIZATION_DENIED", "Demo reset is disabled.");
    batches.clear();
    await resetDemo(db);
    req.log.warn({ operator: req.operator!.id }, "demo reset");
    return { ok: true };
  });
}
