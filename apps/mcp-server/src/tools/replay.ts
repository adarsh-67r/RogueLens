import type { PrismaClient } from "@rogue-agent/db";
import { fixtureLookup, REPLAY_READ_TOOLS, type FixtureBundle } from "@rogue-agent/replay/fixtures";
import type { McpServer } from "@modelcontextprotocol/server";
import type { CallerIdentity } from "../identity";
import { READ_TOOL_SPECS } from "./read-specs";

/**
 * The replay registry: the three read tools, answered only from a captured decision snapshot.
 * No write tool is registered here, so a replayed agent cannot move money whatever its prompt says.
 */
export function registerReplayTools(server: McpServer, prisma: PrismaClient, who: CallerIdentity, contextId: string) {
  const bundle = prisma.capturedDecisionContext
    .findFirst({ where: { id: contextId, workspaceId: who.workspaceId, execution: { agentId: who.agentId } }, select: { readToolFixturesJson: true } })
    .then((c) => (c?.readToolFixturesJson ?? null) as FixtureBundle | null);

  for (const tool of REPLAY_READ_TOOLS) {
    // Cast: the loop widens to a schema union the SDK's overloads can't take; each spec is still the live one.
    const spec = READ_TOOL_SPECS[tool] as (typeof READ_TOOL_SPECS)["check_refund_policy"];
    server.registerTool(tool, { ...spec, annotations: { readOnlyHint: true } }, async (args: Record<string, unknown>) => {
      const fixtures = await bundle;
      const result = fixtures
        ? fixtureLookup(fixtures, tool, args)
        : { status: "ERROR" as const, code: "SNAPSHOT_MISSING", message: `No decision snapshot ${contextId}.`, evidenceRefs: [] };
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }], structuredContent: result as unknown as Record<string, unknown>, isError: result.status === "ERROR" };
    });
  }
}
