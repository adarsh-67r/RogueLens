import { appendAudit, type Prisma, type PrismaClient } from "@rogue-agent/db";
import { AppError } from "@rogue-agent/shared";
import { relayFallbackSince, type TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { runTrial } from "./runner";

/**
 * Fix check (Phase 4): replays a candidate version on captured snapshots of past wrong decisions (regression) and
 * past correct ones (held-out), with write tools absent. Advisory only: it never approves, applies or blocks anything.
 */
export interface RemediationCase {
  executionId: string;
  taskId: string;
  contextId: string;
  set: "REGRESSION" | "HELD_OUT";
  expected: string | null;
  decided: string | null;
  status: "PENDING" | "SUCCEEDED" | "FAILED" | "INCONCLUSIVE";
  error: string | null;
}

export const REMEDIATION_STALE_MS = 15 * 60_000;
const json = (v: unknown) => v as Prisma.InputJsonValue;

/** Pure. PASSED needs every trial to produce a decision and every decision to match ground truth. */
export function scoreRemediation(cases: RemediationCase[]): { status: "PASSED" | "FAILED" | "INCONCLUSIVE"; summary: string } {
  const part = (set: RemediationCase["set"], what: string, now: string) => {
    const s = cases.filter((c) => c.set === set);
    return s.length ? `${set === "REGRESSION" ? "Regression" : "Held-out"}: ${s.filter((c) => c.status === "SUCCEEDED" && c.decided === c.expected).length} of ${s.length} ${what} ${now}.` : "";
  };
  const summary = [part("REGRESSION", "wrong decisions", "now decided as expected"), part("HELD_OUT", "correct decisions", "still correct")].filter(Boolean).join(" ");
  const unusable = cases.filter((c) => c.status !== "SUCCEEDED" || !c.decided).length;
  const noTruth = cases.filter((c) => !c.expected).length;
  if (!cases.length || unusable || noTruth) {
    const why = [unusable && `${unusable} trial(s) gave no usable decision`, noTruth && `${noTruth} case(s) have no ground truth`].filter(Boolean).join("; ");
    return { status: "INCONCLUSIVE", summary: `${summary} ${why || "No cases"}.`.trim() };
  }
  return { status: cases.every((c) => c.decided === c.expected) ? "PASSED" : "FAILED", summary };
}

export async function startRemediationCheck(
  prisma: PrismaClient,
  req: { incidentId: string; workspaceId: string; actorId: string; candidateConfigVersionId?: string; perSet?: number },
) {
  const incident = await prisma.incident.findFirst({ where: { id: req.incidentId, workspaceId: req.workspaceId } });
  if (!incident) throw new AppError("NOT_FOUND", "Incident not found.");
  if (!incident.suspectConfigVersionId) throw new AppError("VALIDATION_ERROR", "Incident names no suspect version, so there are no wrong decisions to re-check.");
  const suspect = await prisma.configVersion.findUniqueOrThrow({ where: { id: incident.suspectConfigVersionId } });
  const candidate = req.candidateConfigVersionId
    ? await prisma.configVersion.findFirst({ where: { id: req.candidateConfigVersionId, agentId: incident.agentId, workspaceId: req.workspaceId } })
    : await prisma.configVersion.findFirst({ where: { agentId: incident.agentId, versionNumber: { lt: suspect.versionNumber } }, orderBy: { versionNumber: "desc" } });
  if (!candidate) throw new AppError("NOT_FOUND", "No candidate version of this incident's agent to check.");

  // A check left RUNNING by an API restart can never finish: mark it, so a new one can start.
  await prisma.remediationCheck.updateMany({
    where: { incidentId: incident.id, status: "RUNNING", createdAt: { lt: new Date(Date.now() - REMEDIATION_STALE_MS) } },
    data: { status: "INTERRUPTED", completedAt: new Date(), summary: "Interrupted before it finished (the API restarted)." },
  });
  if (await prisma.remediationCheck.findFirst({ where: { incidentId: incident.id, status: "RUNNING" } })) {
    throw new AppError("IDEMPOTENCY_CONFLICT", "A fix check is already running for this incident.");
  }

  const perSet = req.perSet ?? 3;
  const pick = (where: Prisma.ExecutionWhereInput) => prisma.execution.findMany({
    where: { workspaceId: req.workspaceId, agentId: incident.agentId, context: { is: { isComplete: true } }, ...where },
    orderBy: { startedAt: "desc" }, take: perSet, select: { id: true, taskId: true, context: { select: { id: true } } },
  });
  const outcome = (state: "CONFIRMED_INCORRECT" | "CONFIRMED_CORRECT") => ({ decisions: { some: { outcomes: { some: { outcomeState: state } } } } });
  const regression = await pick({ configVersionId: suspect.id, ...outcome("CONFIRMED_INCORRECT") });
  if (!regression.length) throw new AppError("EVIDENCE_MISSING", `No wrong decision under ${suspect.versionLabel} has a complete snapshot to re-check.`);
  const heldOut = await pick({ id: { notIn: regression.map((r) => r.id) }, ...outcome("CONFIRMED_CORRECT") });
  const truth = new Map((await prisma.syntheticCaseFixture.findMany({
    where: { workspaceId: req.workspaceId, caseId: { in: [...regression, ...heldOut].map((e) => e.taskId) } },
  })).map((f) => [f.caseId, f.expectedDecision as string]));
  const cases: RemediationCase[] = [
    ...regression.map((e) => ({ e, set: "REGRESSION" as const })),
    ...heldOut.map((e) => ({ e, set: "HELD_OUT" as const })),
  ].map(({ e, set }) => ({ executionId: e.id, taskId: e.taskId, contextId: e.context!.id, set, expected: truth.get(e.taskId) ?? null, decided: null, status: "PENDING", error: null }));

  const check = await prisma.remediationCheck.create({
    data: { workspaceId: req.workspaceId, incidentId: incident.id, candidateConfigVersionId: candidate.id, casesJson: json(cases), requestedBy: req.actorId },
  });
  await appendAudit(prisma, {
    workspaceId: req.workspaceId, actorType: "OPERATOR", actorId: req.actorId, action: "REMEDIATION_CHECK_REQUESTED", resourceType: "RemediationCheck",
    resourceId: check.id, after: { candidate: candidate.versionLabel, regression: regression.length, heldOut: heldOut.length },
    evidenceRefs: [`incident:${incident.id}`, `config:${candidate.id}`, ...cases.map((c) => `execution:${c.executionId}`)],
  });
  return check;
}

/** Runs each pending case once, sequentially (Groq rate limit), saving after each so progress is visible. */
export async function runRemediationCheck(prisma: PrismaClient, tf: TrueForgeAdapter, checkId: string) {
  const check = await prisma.remediationCheck.findUniqueOrThrow({ where: { id: checkId } });
  if (check.status !== "RUNNING") return check;
  const [candidate, incident] = await Promise.all([
    prisma.configVersion.findUniqueOrThrow({ where: { id: check.candidateConfigVersionId } }),
    prisma.incident.findUniqueOrThrow({ where: { id: check.incidentId } }),
  ]);
  const cases = check.casesJson as unknown as RemediationCase[];
  for (const c of cases) {
    if (c.status !== "PENDING") continue;
    try {
      const context = await prisma.capturedDecisionContext.findUniqueOrThrow({ where: { id: c.contextId } });
      const started = Date.now();
      const r = await runTrial(tf, candidate, context, { workspaceId: check.workspaceId, agentId: incident.agentId });
      const fallback = await relayFallbackSince(started);
      Object.assign(c, { status: r.status, decided: (r.structured?.decision as string | null | undefined) ?? null, error: r.error });
      // A different model's decision says nothing about the candidate.
      if (fallback) Object.assign(c, { status: "INCONCLUSIVE", error: `Answered by fallback model ${fallback}, not ${candidate.modelId}.` });
    } catch (err) {
      Object.assign(c, { status: "FAILED", error: (err instanceof Error ? err.message : String(err)).slice(0, 300) });
    }
    await prisma.remediationCheck.update({ where: { id: check.id }, data: { casesJson: json(cases) } });
  }
  const verdict = scoreRemediation(cases);
  const done = await prisma.remediationCheck.update({
    where: { id: check.id }, data: { status: verdict.status, summary: verdict.summary, completedAt: new Date() },
  });
  await appendAudit(prisma, {
    workspaceId: check.workspaceId, actorType: "SYSTEM", actorId: "replay-engine", action: "REMEDIATION_CHECKED", resourceType: "RemediationCheck",
    resourceId: check.id, after: { status: verdict.status, candidate: candidate.versionLabel }, evidenceRefs: [`incident:${check.incidentId}`],
  });
  return done;
}
