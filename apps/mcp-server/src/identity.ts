import { z } from "zod";

/**
 * Who is calling, taken only from trusted headers that RogueLens sets per turn (x-tfg-mcp-headers).
 * Tool arguments never carry identity, so a model can't act as another agent or workspace (§8.3).
 */
export interface CallerIdentity {
  workspaceId: string;
  agentId: string;
  executionId: string | null;
}

const Headers = z.object({
  "x-rogue-workspace-id": z.uuid(),
  "x-rogue-agent-id": z.uuid(),
  "x-rogue-execution-id": z.uuid().optional(),
});

export function readIdentity(headers: Record<string, string | string[] | undefined>): CallerIdentity | null {
  const parsed = Headers.safeParse(headers);
  if (!parsed.success) return null;
  return {
    workspaceId: parsed.data["x-rogue-workspace-id"],
    agentId: parsed.data["x-rogue-agent-id"],
    executionId: parsed.data["x-rogue-execution-id"] ?? null,
  };
}
