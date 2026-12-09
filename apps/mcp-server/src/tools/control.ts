import { executeApprovedQuarantine, type PrismaClient } from "@rogue-agent/db";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { CallerIdentity } from "../identity";

/**
 * RogueLens's own irreversible action. TrueForge pauses before every call (requireApprovalForTools),
 * and the tool itself still refuses unless an operator-APPROVED ApprovalRequest exists in the DB:
 * the runtime pause and the stored approval are two independent locks.
 */
export function registerControlTools(server: McpServer, prisma: PrismaClient, who: CallerIdentity, incidentId: string) {
  server.registerTool(
    "quarantine_tool",
    {
      description:
        "Freeze one tool of the suspect agent (set it to BLOCK) so it cannot act until a human restores it. Requires human approval.",
      inputSchema: z.object({
        toolName: z.enum(["issue_refund", "escalate_case"]),
        reason: z.string().min(1).max(500),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    async ({ toolName }) => {
      const result = await executeApprovedQuarantine(prisma, {
        workspaceId: who.workspaceId, agentId: who.agentId, incidentId, toolName, actorId: "investigator-agent",
      });
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }], isError: result.status !== "EXECUTED" };
    },
  );
}
