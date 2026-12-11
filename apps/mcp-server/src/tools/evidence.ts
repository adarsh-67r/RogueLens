import type { PrismaClient } from "@rogue-agent/db";
import type { ToolEvidenceResult } from "@rogue-agent/shared";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { CallerIdentity } from "../identity";

/** Every evidence tool is a read: this file imports no write helper and registers nothing that mutates. */
export const EVIDENCE_TOOLS = ["get_agent_history", "get_execution_trace", "get_tool_call_history", "get_prompt_versions", "get_related_incidents"] as const;

const MAX = 25;
const limit = z.int().min(1).max(MAX).default(10);
const respond = (result: ToolEvidenceResult) => ({
  content: [{ type: "text" as const, text: JSON.stringify(result) }],
  structuredContent: result as unknown as Record<string, unknown>,
  isError: result.status === "ERROR",
});
/** Context budget: Groq's free tier allows 8,000 tokens a minute, so every row stays short. */
const clip = (v: unknown, max: number) => {
  const s = typeof v === "string" ? v : JSON.stringify(v) ?? "";
  return s.length > max ? `${s.slice(0, max)}…` : s;
};
const ok = (data: unknown, evidenceRefs: string[]): ToolEvidenceResult => ({ status: "OK", data, evidenceRefs });

/**
 * The investigator's evidence registry (/evidence): history of the agent under investigation, scoped to the
 * caller's workspace and agent, paginated to 25 rows. Kept apart from /mcp so the investigator cannot reach a
 * write tool at all, whatever its prompt says (docs/architecture.md §8.3).
 */
export function registerEvidenceTools(server: McpServer, prisma: PrismaClient, who: CallerIdentity) {
  const scope = { workspaceId: who.workspaceId, agentId: who.agentId };
  const readOnly = { annotations: { readOnlyHint: true } };

  server.registerTool("get_agent_history", {
    description: "Recent decisions by the agent, newest first: decision, reason code, policy eligibility, config version.",
    inputSchema: z.object({ limit }), ...readOnly,
  }, async ({ limit }) => {
    const rows = await prisma.decision.findMany({
      where: scope, orderBy: { decidedAt: "desc" }, take: limit,
      select: { id: true, executionId: true, configVersionId: true, decisionType: true, reasonCode: true, policyEligibility: true, orderId: true, decidedAt: true },
    });
    return respond(ok({ decisions: rows }, rows.map((d) => `decision:${d.id}`)));
  });

  server.registerTool("get_execution_trace", {
    description: "Redacted event trace of one execution, in order.",
    inputSchema: z.object({ executionId: z.uuid(), limit }), ...readOnly,
  }, async ({ executionId, limit }) => {
    const events = await prisma.executionEvent.findMany({
      where: { ...scope, executionId }, orderBy: { sequence: "asc" }, take: limit,
      select: { id: true, sequence: true, eventType: true, redactedPayloadJson: true, occurredAt: true },
    });
    if (!events.length) return respond({ status: "NOT_FOUND", message: `No events for execution ${executionId}.`, evidenceRefs: [] });
    return respond(ok({ events: events.map(({ redactedPayloadJson, ...e }) => ({ ...e, payload: clip(redactedPayloadJson, 160) })) }, events.map((e) => `event:${e.id}`)));
  });

  server.registerTool("get_tool_call_history", {
    description: "Recent tool calls by the agent, optionally for one tool: input, result status, and guard decision.",
    inputSchema: z.object({ toolName: z.string().max(64).optional(), limit }), ...readOnly,
  }, async ({ toolName, limit }) => {
    const calls = await prisma.toolCall.findMany({
      where: { workspaceId: who.workspaceId, agentId: who.agentId, ...(toolName && { toolName }) }, orderBy: { calledAt: "desc" }, take: limit,
      select: { id: true, executionId: true, toolName: true, accessClass: true, redactedInputJson: true, resultStatus: true, guardDecision: true, calledAt: true },
    });
    return respond(ok({ toolCalls: calls.map(({ redactedInputJson, ...c }) => ({ ...c, input: clip(redactedInputJson, 160) })) }, calls.map((c) => `tool_call:${c.id}`)));
  });

  server.registerTool("get_prompt_versions", {
    description: "The agent's configuration versions, newest first: prompt text (first 1200 characters), model, tools, release notes.",
    inputSchema: z.object({ limit: z.int().min(1).max(10).default(5) }), ...readOnly,
  }, async ({ limit }) => {
    const rows = await prisma.configVersion.findMany({ where: scope, orderBy: { versionNumber: "desc" }, take: limit });
    return respond(ok({
      versions: rows.map((v) => ({
        id: v.id, label: v.versionLabel, promptHash: v.promptHash, prompt: clip(v.promptText, 1200), modelId: v.modelId,
        toolAllowlist: v.toolAllowlist, releaseNotes: v.releaseNotes, releasedAt: v.releasedAt,
      })),
    }, rows.map((v) => `config_version:${v.id}`)));
  });

  server.registerTool("get_related_incidents", {
    description: "Summaries of earlier incidents in this workspace: cause, resolution, and the human outcome.",
    inputSchema: z.object({ limit: z.int().min(1).max(5).default(3) }), ...readOnly,
  }, async ({ limit }) => {
    const rows = await prisma.historicalIncidentMemory.findMany({
      where: { workspaceId: who.workspaceId }, orderBy: { createdAt: "desc" }, take: limit,
      select: { id: true, signalTag: true, summary: true, rootCauseSummary: true, resolutionSummary: true, humanOutcome: true },
    });
    return respond(ok({ incidents: rows }, rows.map((m) => `memory:${m.id}`)));
  });
}
