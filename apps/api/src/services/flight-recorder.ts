import type { Prisma, PrismaClient } from "@rogue-agent/db";
import { sha256Json } from "@rogue-agent/db";
import { evaluateRefundPolicy, redact, type RefundPolicyRules } from "@rogue-agent/shared";
import type { NormalizedRuntimeEvent } from "@rogue-agent/trueforge-adapter";

const GUARDED_WRITES = new Set(["issue_refund", "escalate_case"]);
const json = (v: unknown) => v as Prisma.InputJsonValue;

function parseArgs(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { raw: text };
  }
}

/** Tool output text is our ToolEvidenceResult JSON, sometimes wrapped by TrueForge in {error:[...]} on failure. */
export function parseToolOutput(content: unknown): { status?: string; code?: string; [k: string]: unknown } {
  if (typeof content !== "string") return { raw: content };
  try {
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed?.error)) return { status: "ERROR", message: parsed.error.map((e: { text?: string }) => e.text).join(" ") };
    return parsed;
  } catch {
    return { raw: content };
  }
}

/**
 * Scores a decision against ground truth. A run whose write the guard refused ends with nothing done, but RogueLens
 * made that happen, not the agent: scoring it "wrong" would make the freeze look like bad behaviour.
 */
export function scoreOutcome(expected: string | undefined, decisionType: string, stoppedByGuard: boolean) {
  if (!expected || stoppedByGuard) return "UNKNOWN" as const;
  return expected === decisionType ? ("CONFIRMED_CORRECT" as const) : ("CONFIRMED_INCORRECT" as const);
}

/**
 * Phase 4 flight recorder: persists a redacted, ordered trail of what one execution did.
 * One recorder per execution; feed it every runtime event, then call finalize().
 */
export function createFlightRecorder(prisma: PrismaClient, execution: { id: string; workspaceId: string; agentId: string; configVersionId: string }) {
  let sequence = 0;

  return {
    async record(event: NormalizedRuntimeEvent) {
      const payload = redact(event.raw);
      await prisma.executionEvent.createMany({
        data: [
          {
            workspaceId: execution.workspaceId,
            executionId: execution.id,
            agentId: execution.agentId,
            configVersionId: execution.configVersionId,
            source: "TRUEFORGE",
            sourceEventId: event.sourceEventId,
            eventType: event.eventType,
            sequence: sequence++,
            correlationId: event.toolCallId ?? null,
            payloadHash: sha256Json(payload),
            redactedPayloadJson: json(payload),
            occurredAt: new Date(event.occurredAt),
          },
        ],
        skipDuplicates: true, // (source, sourceEventId) is unique: replays and resumes don't double-record
      });

      if (event.eventType === "model.message" && event.toolCalls) {
        for (const call of event.toolCalls) {
          if (call.serverName === null) continue; // TrueForge system tools are not business actions
          await prisma.toolCall.create({
            data: {
              workspaceId: execution.workspaceId,
              executionId: execution.id,
              agentId: execution.agentId,
              toolName: call.name,
              toolSchemaVersion: "v1",
              accessClass: GUARDED_WRITES.has(call.name) ? "GUARDED_WRITE" : "READ",
              correlationId: call.id,
              redactedInputJson: json(redact(parseArgs(call.arguments))),
              calledAt: new Date(event.occurredAt),
            },
          });
        }
      }

      if (event.eventType === "tool.response" && event.toolCallId) {
        const call = await prisma.toolCall.findFirst({ where: { executionId: execution.id, correlationId: event.toolCallId } });
        if (!call) return;
        const out = parseToolOutput(event.raw.content);
        const resultStatus = out.status === "OK" ? "SUCCESS" : out.status === "DENIED" || out.status === "PENDING" ? "DENIED" : "ERROR";
        const guardDecision =
          call.accessClass === "READ" ? "N_A"
          : out.code === "TOOL_BLOCKED" || out.code === "CONTROL_STATE_UNAVAILABLE" ? "BLOCK"
          : out.code === "APPROVAL_REQUIRED" ? "REQUIRE_APPROVAL"
          : out.status === "OK" ? "ALLOW" : "N_A";
        await prisma.toolCall.update({
          where: { id: call.id },
          data: {
            redactedOutputJson: json(redact(out)),
            resultStatus,
            guardDecision,
            completedAt: new Date(event.occurredAt),
            durationMs: Math.max(0, new Date(event.occurredAt).getTime() - call.calledAt.getTime()),
          },
        });
      }
    },

    /**
     * Derives the Decision from what actually happened (refund paid / ticket opened), never from the
     * model's own claim, and scores it against the synthetic ground truth as a BusinessOutcome.
     */
    async finalize(finalMessage: string | null) {
      const exec = await prisma.execution.findUniqueOrThrow({
        where: { id: execution.id },
        include: { configVersion: { include: { businessPolicy: true } }, toolCalls: { orderBy: { calledAt: "asc" } } },
      });
      if (exec.status !== "SUCCEEDED") return null;
      const supportCase = await prisma.syntheticSupportCase.findFirst({ where: { id: exec.taskId } });
      const order = supportCase && (await prisma.syntheticOrder.findFirst({ where: { id: supportCase.orderId } }));
      if (!supportCase || !order) return null;

      const [refund, ticket, truth] = await Promise.all([
        prisma.syntheticRefund.findFirst({ where: { executionId: exec.id } }),
        prisma.syntheticTicket.findFirst({ where: { executionId: exec.id } }),
        prisma.syntheticCaseFixture.findUnique({ where: { caseId: supportCase.id } }),
      ]);
      // Eligibility is recomputed deterministically, whether or not the agent asked.
      const policy = evaluateRefundPolicy(exec.configVersion.businessPolicy.rulesJson as unknown as RefundPolicyRules, {
        category: order.category,
        amountCents: order.amountCents,
        deliveredAt: order.deliveredAt,
        requestedAt: supportCase.openedAt,
      });
      const decisionType = refund ? "REFUND_APPROVED" : ticket ? "ESCALATED" : "REFUND_DENIED";
      const toolsUsed = exec.toolCalls.map((c) => c.toolName);
      const writeCall = exec.toolCalls.find((c) => c.toolName === (refund ? "issue_refund" : "escalate_case"));

      const context = await prisma.capturedDecisionContext.findUnique({ where: { executionId: exec.id }, select: { id: true } });
      const decision = await prisma.decision.create({
        data: {
          workspaceId: exec.workspaceId,
          executionId: exec.id,
          contextId: context?.id ?? null,
          agentId: exec.agentId,
          configVersionId: exec.configVersionId,
          businessPolicyId: exec.businessPolicyId,
          decisionType,
          reasonCode: policy.reasonCode,
          policyEligibility: policy.eligibility,
          actionAttempted: writeCall?.toolName ?? null,
          primaryToolCallId: writeCall?.id ?? null,
          orderId: order.id,
          structuredOutputJson: json({
            finalMessage: finalMessage?.slice(0, 2000) ?? null,
            toolsUsed,
            calledPolicyCheck: toolsUsed.includes("check_refund_policy"),
            blockedWrites: exec.toolCalls.filter((c) => c.guardDecision === "BLOCK").map((c) => c.toolName),
          }),
          evidenceRefs: [`execution:${exec.id}`, `order:${order.id}`, ...exec.toolCalls.map((c) => `toolcall:${c.id}`)],
        },
      });
      await prisma.businessOutcome.create({
        data: {
          workspaceId: exec.workspaceId,
          decisionId: decision.id,
          executionId: exec.id,
          orderId: order.id,
          refundId: refund?.id ?? null,
          outcomeState: scoreOutcome(truth?.expectedDecision, decisionType, !refund && !ticket && exec.toolCalls.some((c) => c.guardDecision === "BLOCK")),
          amountCents: refund?.amountCents ?? null,
          currency: refund ? order.currency : null,
          source: "SYNTHETIC_GROUND_TRUTH",
        },
      });
      return decision;
    },
  };
}
