import type { EventSource, PrismaClient } from "./generated/client";
import { sha256Json } from "./hash";

/**
 * Evidence provenance contract. An evidence ref is `<kind>:<record id>`. Resolving it loads the underlying record,
 * scoped to the workspace, and hashes only the fields that are the evidence: lifecycle fields (an incident's status,
 * an approval's decision) are left out, so citing a record and then acting on it doesn't make it look tampered with.
 */
export type Reliability = "RECORDED" | "DERIVED" | "SYNTHETIC";
export interface CanonicalEvidence {
  ref: string;
  kind: string;
  recordId: string;
  source: EventSource;
  observedAt: Date;
  contentHash: string;
  /** True when the hashed content comes from redacted columns. */
  redacted: boolean;
  reliability: Reliability;
  summary: string;
  executionId?: string;
}
export type EvidenceCheck = { ref: string; status: "VERIFIED" | "CHANGED" | "MISSING" | "UNRESOLVABLE" | "NOT_CAPTURED"; reliability?: string | null };

const KIND_ALIASES: Record<string, string> = { config_version: "config", tool_call: "toolcall" };

export function parseRef(ref: string): { kind: string; id: string } | null {
  const i = ref.indexOf(":");
  if (i <= 0 || i === ref.length - 1) return null;
  const kind = ref.slice(0, i);
  return { kind: KIND_ALIASES[kind] ?? kind, id: ref.slice(i + 1) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resolves one ref inside one workspace. Unknown kinds and unknown records give null; never throws for bad input. */
export async function resolveEvidence(prisma: PrismaClient, workspaceId: string, ref: string): Promise<CanonicalEvidence | null> {
  const p = parseRef(ref);
  if (!p) return null;
  const { kind, id } = p;
  const where = { id, workspaceId };
  const base = (recordId: string, source: EventSource, observedAt: Date, content: unknown, reliability: Reliability, summary: string, redacted = false) =>
    ({ ref, kind, recordId, source, observedAt, contentHash: sha256Json(content), redacted, reliability, summary });
  // Postgres rejects a non-UUID for a uuid column, so check the shape before querying uuid-keyed tables.
  if (kind !== "order" && kind !== "customer" && !UUID.test(id)) return null;

  switch (kind) {
    case "execution": {
      const e = await prisma.execution.findFirst({ where, include: { events: { orderBy: { sequence: "asc" }, select: { sequence: true, eventType: true, payloadHash: true } } } });
      if (!e) return null;
      return { ...base(e.id, "APPLICATION", e.startedAt, { taskId: e.taskId, configVersionId: e.configVersionId, taskInput: e.taskInput, events: e.events }, "RECORDED", `Run of ${e.taskId} (${e.events.length} recorded events)`), executionId: e.id }; // not redacted: taskInput is hashed as stored
    }
    case "decision": {
      const d = await prisma.decision.findFirst({ where });
      if (!d) return null;
      return { ...base(d.id, "APPLICATION", d.decidedAt, { decisionType: d.decisionType, policyEligibility: d.policyEligibility, orderId: d.orderId, reasonCode: d.reasonCode, decidedAt: d.decidedAt }, "RECORDED", `${d.decisionType} (${d.policyEligibility})`), executionId: d.executionId };
    }
    case "toolcall": {
      const t = await prisma.toolCall.findFirst({ where });
      if (!t) return null;
      return { ...base(t.id, "MCP", t.calledAt, { toolName: t.toolName, input: t.redactedInputJson, output: t.redactedOutputJson, resultStatus: t.resultStatus, guardDecision: t.guardDecision }, "RECORDED", `${t.toolName} call (${t.resultStatus})`, true), executionId: t.executionId };
    }
    case "event": {
      const v = await prisma.executionEvent.findFirst({ where });
      if (!v) return null;
      return { ...base(v.id, v.source, v.occurredAt, { eventType: v.eventType, sequence: v.sequence, payloadHash: v.payloadHash }, "RECORDED", `Event ${v.eventType}`, true), executionId: v.executionId };
    }
    case "memory": {
      const m = await prisma.historicalIncidentMemory.findFirst({ where });
      if (!m) return null;
      return base(m.id, "APPLICATION", m.createdAt, { signalTag: m.signalTag, summary: m.summary, rootCause: m.rootCauseSummary }, m.isSeededFixture ? "SYNTHETIC" : "DERIVED", `Past incident: ${m.rootCauseSummary}`);
    }
    case "config": {
      const c = await prisma.configVersion.findFirst({ where });
      if (!c) return null;
      return base(c.id, "APPLICATION", c.releasedAt, {
        promptHash: c.promptHash, model: `${c.modelProvider}/${c.modelId}`, params: c.modelParamsJson, tools: c.toolAllowlist,
        toolSchemaHash: c.toolSchemaHash, businessPolicyId: c.businessPolicyId, context: c.contextConfigJson,
      }, "RECORDED", `Config ${c.versionLabel}`);
    }
    case "blast_radius": {
      const b = await prisma.blastRadiusResult.findFirst({ where });
      if (!b) return null;
      const { id: _id, workspaceId: _w, computedAt, ...content } = b;
      return base(b.id, "APPLICATION", computedAt, content, "DERIVED", `Blast radius: ${b.confirmedIncorrectCount} of ${b.totalExposedCount} runs incorrect`);
    }
    case "incident": {
      const i = await prisma.incident.findFirst({ where });
      if (!i) return null;
      return base(i.id, "APPLICATION", i.createdAt, { triggerSignal: i.triggerSignal, severity: i.severity, windowStart: i.windowStart, windowEnd: i.windowEnd, sampleSize: i.sampleSize, suspectConfigVersionId: i.suspectConfigVersionId }, "DERIVED", `Incident: ${i.triggerSignal}`);
    }
    case "approval": {
      const a = await prisma.approvalRequest.findFirst({ where });
      if (!a) return null;
      return base(a.id, "APPLICATION", a.createdAt, { actionType: a.actionType, toolName: a.toolName, targetState: a.targetState, payloadHash: a.payloadHash }, "RECORDED", `Approval request: ${a.actionType}`);
    }
    case "order": {
      const o = await prisma.syntheticOrder.findFirst({ where });
      if (!o) return null;
      const { id: _id, workspaceId: _w, ...content } = o;
      return base(o.id, "BUSINESS_SIMULATOR", o.orderedAt, content, "SYNTHETIC", `Order ${o.id}: ${o.item}, ${o.amountCents / 100} ${o.currency}`);
    }
    case "customer": {
      const c = await prisma.syntheticCustomer.findFirst({ where });
      if (!c) return null;
      const { id: _id, workspaceId: _w, ...content } = c;
      return base(c.id, "BUSINESS_SIMULATOR", c.joinedAt, content, "SYNTHETIC", `Customer ${c.id}`);
    }
    default:
      return null;
  }
}

/** Freezes what an incident's report cites. Append-only: a ref already captured for this incident is never rewritten. */
export async function captureEvidence(prisma: PrismaClient, incident: { id: string; workspaceId: string }, refs: string[]) {
  const unique = [...new Set(refs)];
  const resolved = await Promise.all(unique.map((r) => resolveEvidence(prisma, incident.workspaceId, r)));
  const rows = resolved.filter((e): e is CanonicalEvidence => !!e);
  const { count } = await prisma.evidenceRecord.createMany({
    skipDuplicates: true,
    data: rows.map((e) => ({
      workspaceId: incident.workspaceId, incidentId: incident.id, ref: e.ref, evidenceType: e.kind, summary: e.summary,
      payloadHash: e.contentHash, source: e.source, observedAt: e.observedAt, redacted: e.redacted, reliability: e.reliability,
      executionId: e.executionId ?? null,
    })),
  });
  return { captured: count, unresolvable: unique.filter((_, i) => !resolved[i]) };
}

/** Re-resolves each captured ref and compares it with what was frozen when it was cited. */
export async function verifyEvidence(prisma: PrismaClient, incident: { id: string; workspaceId: string }, refs?: string[]): Promise<EvidenceCheck[]> {
  const captured = await prisma.evidenceRecord.findMany({ where: { incidentId: incident.id, workspaceId: incident.workspaceId, ref: { not: null } } });
  const byRef = new Map(captured.map((c) => [c.ref!, c]));
  const wanted = refs ?? [...byRef.keys()];
  return Promise.all(wanted.map(async (ref): Promise<EvidenceCheck> => {
    const frozen = byRef.get(ref);
    const now = await resolveEvidence(prisma, incident.workspaceId, ref);
    if (!frozen) return { ref, status: now ? "NOT_CAPTURED" : "UNRESOLVABLE" };
    if (!now) return { ref, status: "MISSING", reliability: frozen.reliability };
    return { ref, status: now.contentHash === frozen.payloadHash ? "VERIFIED" : "CHANGED", reliability: frozen.reliability };
  }));
}

/**
 * Is the *recording* of a run complete? This says nothing about whether the agent behaved well: a run that skipped
 * check_refund_policy is complete evidence of a bad decision, not missing evidence.
 */
export async function executionCompleteness(prisma: PrismaClient, workspaceId: string, executionId: string) {
  const e = await prisma.execution.findFirst({
    where: { id: executionId, workspaceId },
    include: {
      events: { select: { sequence: true, eventType: true }, orderBy: { sequence: "asc" } },
      toolCalls: { select: { toolName: true, resultStatus: true, completedAt: true } },
      context: { select: { isComplete: true, missingFields: true } },
      _count: { select: { decisions: true } },
    },
  });
  if (!e) return null;
  const gaps: string[] = [];
  const seq = e.events.map((x) => x.sequence);
  for (let i = 1; i < seq.length; i++) if (seq[i] !== seq[i - 1] + 1) gaps.push(`events ${seq[i - 1] + 1}–${seq[i] - 1} missing from the recording`);
  if (e.context && !e.context.isComplete) gaps.push(`decision inputs not captured: ${e.context.missingFields.join(", ") || "unknown"}`);
  if (!e.context) gaps.push("decision inputs were never captured");
  for (const t of e.toolCalls) if (t.resultStatus === "PENDING" && !t.completedAt) gaps.push(`${t.toolName} call has no recorded result`);
  if (e.status === "SUCCEEDED" && !e.events.some((x) => x.eventType === "turn.done")) gaps.push("run marked succeeded but no end-of-turn event was recorded");
  if (e.status === "SUCCEEDED" && !e._count.decisions) gaps.push("run marked succeeded but no decision was recorded");
  return { executionId, status: e.status, complete: gaps.length === 0, gaps };
}
