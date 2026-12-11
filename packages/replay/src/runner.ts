import { appendAudit, sha256Json, type Prisma, type PrismaClient } from "@rogue-agent/db";
import { AppError } from "@rogue-agent/shared";
import { relayFallbackSince, toResourceName, type TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { classifyReplay, parseDecision, type TrialOutcome } from "./classifier";
import { availableExperiments, describeExperiment, REPLAY_FIXED_FACTORS, variantSpec, type Experiment } from "./experiments";
import { REPLAY_READ_TOOLS } from "./fixtures";

export const REPLAY_MCP_SERVER = "roguelens-replay";
/** Older than this and still unclassified means its in-process trials were lost to a restart. */
export const REPLAY_STALE_MS = 15 * 60_000;
const json = (v: unknown) => v as Prisma.InputJsonValue;

// Appended identically to both versions' input, so it can't explain a difference between them.
const REPLAY_NOTE =
  "\n\nReplay mode: this is a re-run of a past case. Tools that change anything (issue_refund, escalate_case) are not available. " +
  "Use the read tools as you normally would, then reply with the one line DECISION you would take.";

export interface ReplayRequest {
  incidentId: string;
  workspaceId: string;
  actorId: string;
  sourceExecutionId?: string;
  baselineConfigVersionId?: string;
  variantConfigVersionId?: string;
  experiment?: Experiment;
}

/** Only the read tools a replay may call; write tools are dropped whatever the allowlist says. */
export const readOnlyTools = (allowlist: string[]) =>
  allowlist.filter((t): t is (typeof REPLAY_READ_TOOLS)[number] => (REPLAY_READ_TOOLS as readonly string[]).includes(t));

/**
 * Creates a ReplayCase for one bad decision: suspect version (variant) vs the version before it (baseline).
 * An incomplete snapshot gets an INCONCLUSIVE case with its missing fields and no trials.
 */
export async function createReplayCase(prisma: PrismaClient, req: ReplayRequest) {
  const incident = await prisma.incident.findFirst({ where: { id: req.incidentId, workspaceId: req.workspaceId } });
  if (!incident) throw new AppError("NOT_FOUND", "Incident not found.");
  const variantId = req.variantConfigVersionId ?? incident.suspectConfigVersionId;
  if (!variantId) throw new AppError("VALIDATION_ERROR", "Incident names no suspect config version to replay.");
  const variant = await prisma.configVersion.findUniqueOrThrow({ where: { id: variantId } });
  const baseline = req.baselineConfigVersionId
    ? await prisma.configVersion.findUniqueOrThrow({ where: { id: req.baselineConfigVersionId } })
    : await prisma.configVersion.findFirst({ where: { agentId: variant.agentId, versionNumber: { lt: variant.versionNumber } }, orderBy: { versionNumber: "desc" } });
  if (!baseline) throw new AppError("VALIDATION_ERROR", "No earlier config version to compare against.");
  const experiment = req.experiment ?? "VERSION_SWAP";
  if (!availableExperiments(baseline, variant).includes(experiment)) {
    throw new AppError("VALIDATION_ERROR", `${variant.versionLabel} does not change that factor, so there is nothing to test.`);
  }

  // Default source: the most recent confirmed-wrong decision under the suspect version that has a snapshot.
  const source = req.sourceExecutionId
    ? await prisma.execution.findFirst({ where: { id: req.sourceExecutionId, workspaceId: req.workspaceId }, include: { context: true, decisions: true } })
    : await prisma.execution.findFirst({
        where: { agentId: incident.agentId, configVersionId: variant.id, context: { isNot: null }, decisions: { some: { outcomes: { some: { outcomeState: "CONFIRMED_INCORRECT" } } } } },
        orderBy: { startedAt: "desc" },
        include: { context: true, decisions: true },
      });
  if (!source) throw new AppError("EVIDENCE_MISSING", "No wrong decision under the suspect version has a captured snapshot to replay.");
  // Trials run in-process: a replay left unclassified by an API restart can never finish. Close it so it stops looking live.
  await prisma.replayCase.updateMany({
    where: { incidentId: incident.id, resultClass: null, createdAt: { lt: new Date(Date.now() - REPLAY_STALE_MS) } },
    data: { resultClass: "FAILED", confidenceNote: "Interrupted before it finished (the API restarted). Start a new replay." },
  });
  const context = source.context;
  if (!context) throw new AppError("EVIDENCE_MISSING", `Execution ${source.id} has no captured decision snapshot.`);

  const replayCase = await prisma.replayCase.create({
    data: {
      workspaceId: req.workspaceId, incidentId: incident.id, sourceExecutionId: source.id, sourceDecisionId: source.decisions[0]?.id ?? null,
      contextId: context.id, baselineConfigVersionId: baseline.id, variantConfigVersionId: variant.id,
      experiment, interventionSummary: describeExperiment(experiment, baseline.versionLabel, variant.versionLabel),
      ...(context.isComplete ? {} : {
        resultClass: "INCONCLUSIVE" as const,
        confidenceNote: "The decision snapshot is incomplete, so no trials were run.",
        limitations: context.missingFields.map((f) => `Missing: ${f}`),
      }),
    },
  });
  await appendAudit(prisma, {
    workspaceId: req.workspaceId, actorType: "OPERATOR", actorId: req.actorId, action: "REPLAY_REQUESTED", resourceType: "ReplayCase",
    resourceId: replayCase.id, after: { baseline: baseline.versionLabel, variant: variant.versionLabel, experiment, sourceExecutionId: source.id },
    evidenceRefs: [`incident:${incident.id}`, `execution:${source.id}`, `context:${context.id}`],
  });
  return replayCase;
}

/** Runs K trials per version (interleaved, sequential for Groq's rate limit), then classifies. Safe to resume. */
export async function runReplayTrials(prisma: PrismaClient, tf: TrueForgeAdapter, replayCaseId: string, trials = 3) {
  const rc = await prisma.replayCase.findUniqueOrThrow({ where: { id: replayCaseId } });
  if (rc.resultClass) return rc; // already classified (or INCONCLUSIVE on an incomplete snapshot)
  const [context, baseline, variant, source] = await Promise.all([
    prisma.capturedDecisionContext.findUniqueOrThrow({ where: { id: rc.contextId } }),
    prisma.configVersion.findUniqueOrThrow({ where: { id: rc.baselineConfigVersionId } }),
    prisma.configVersion.findUniqueOrThrow({ where: { id: rc.variantConfigVersionId } }),
    prisma.execution.findUniqueOrThrow({ where: { id: rc.sourceExecutionId } }),
  ]);
  const fixtureBundleHash = sha256Json(context.readToolFixturesJson);
  // Rebuilt from the stored experiment, so a resumed run keeps testing the same thing.
  const variantRun = variantSpec(baseline, variant, rc.experiment as Experiment);

  for (let trial = 1; trial <= trials; trial++) {
    for (const cv of [baseline, variantRun]) {
      // variantRun keeps the suspect's id, so its trials stay distinct from the baseline's in the unique key.
      const done = await prisma.replayRun.findUnique({ where: { replayCaseId_configVersionId_trialNumber: { replayCaseId: rc.id, configVersionId: cv.id, trialNumber: trial } } });
      if (done) continue;
      const started = Date.now();
      let outcome: { status: TrialOutcome["status"]; structured: Record<string, unknown> | null; error: string | null };
      try {
        outcome = await runTrial(tf, cv, context, { workspaceId: rc.workspaceId, agentId: source.agentId });
      } catch (err) {
        outcome = { status: "FAILED", structured: null, error: err instanceof Error ? err.message : String(err) };
      }
      const fallbackModel = await relayFallbackSince(started);
      await prisma.replayRun.create({
        data: {
          workspaceId: rc.workspaceId, replayCaseId: rc.id, configVersionId: cv.id, trialNumber: trial,
          // What served; the requested model is kept beside the decision.
          modelProvider: fallbackModel ? "fallback" : cv.modelProvider, modelId: fallbackModel || cv.modelId, modelParamsJson: json(cv.modelParamsJson),
          inputSnapshotHash: context.snapshotHash, fixtureBundleHash,
          structuredDecisionJson: json({ ...outcome.structured, requestedModel: cv.modelId, fallbackModel }),
          status: outcome.status, durationMs: Date.now() - started, errorMessage: outcome.error?.slice(0, 1000) ?? null,
        },
      });
    }
  }

  const runs = await prisma.replayRun.findMany({ where: { replayCaseId: rc.id } });
  const outcomes = (cvId: string) =>
    runs.filter((r) => r.configVersionId === cvId).map((r) => {
      const s = r.structuredDecisionJson as { decision?: string | null; fallbackModel?: string | null } | null;
      return { status: r.status, decision: s?.decision ?? null, fallbackModel: s?.fallbackModel };
    });
  const verdict = classifyReplay(outcomes(baseline.id), outcomes(variant.id), 2, baseline.modelId !== variantRun.modelId);
  const updated = await prisma.replayCase.update({
    where: { id: rc.id },
    data: { resultClass: verdict.resultClass, confidenceNote: verdict.confidenceNote, limitations: [...verdict.limitations, "Write tools were absent; decisions are what the agent said it would do.", REPLAY_FIXED_FACTORS] },
  });
  await appendAudit(prisma, {
    workspaceId: rc.workspaceId, actorType: "SYSTEM", actorId: "replay-engine", action: "REPLAY_COMPLETED", resourceType: "ReplayCase",
    resourceId: rc.id, after: { resultClass: verdict.resultClass }, evidenceRefs: [`incident:${rc.incidentId}`],
  });
  return updated;
}

export async function runTrial(
  tf: TrueForgeAdapter,
  cv: { promptText: string; modelId: string; modelParamsJson: unknown; toolAllowlist: string[]; versionLabel: string },
  context: { id: string; taskInputSnapshot: string },
  who: { workspaceId: string; agentId: string },
) {
  const readOnly = readOnlyTools(cv.toolAllowlist);
  const { sessionId } = await tf.createSession({
    agent: {
      spec: {
        instructions: cv.promptText,
        model: `groq/${toResourceName(cv.modelId)}`,
        modelParams: { maxTokens: 4096, ...(cv.modelParamsJson as Record<string, unknown>) },
        mcpServers: [{ name: REPLAY_MCP_SERVER, enableTools: readOnly, preload: true, requireApprovalForTools: [] }],
        config: { dynamicSubAgents: { enabled: false }, iterationLimit: 12 },
      },
    },
    metadata: { replay: "true", contextId: context.id, configVersion: cv.versionLabel },
  });
  const { turnId } = await tf.startTurn({
    sessionId,
    prompt: context.taskInputSnapshot + REPLAY_NOTE,
    mcpHeaders: { [REPLAY_MCP_SERVER]: { "x-rogue-workspace-id": who.workspaceId, "x-rogue-agent-id": who.agentId, "x-rogue-replay-context-id": context.id } },
  });

  const toolsCalled: string[] = [];
  let finalMessage: string | null = null;
  for await (const event of tf.streamTurn(sessionId, turnId)) {
    if (event.eventType === "model.message") {
      for (const c of event.toolCalls ?? []) toolsCalled.push(c.name);
      if (typeof event.raw.content === "string" && event.raw.content.trim()) finalMessage = event.raw.content;
    }
    if (event.eventType !== "turn.done") continue;
    if (event.status !== "done") {
      const state = event.raw.state as { message?: string } | undefined;
      return { status: "FAILED" as const, structured: null, error: state?.message ?? `Turn ended ${event.status}` };
    }
    const decision = parseDecision(finalMessage);
    return {
      status: decision ? ("SUCCEEDED" as const) : ("INCONCLUSIVE" as const),
      structured: { decision, toolsCalled, calledPolicyCheck: toolsCalled.includes("check_refund_policy"), finalMessage: finalMessage?.slice(0, 1000) ?? null },
      error: decision ? null : "Agent did not state a DECISION line.",
    };
  }
  return { status: "FAILED" as const, structured: null, error: "Stream ended before turn.done." };
}
