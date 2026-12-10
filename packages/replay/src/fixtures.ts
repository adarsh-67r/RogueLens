import type { ToolEvidenceResult } from "@rogue-agent/shared";

/** The only tools a replay can call. Write tools are not in this list, so they are never registered. */
export const REPLAY_READ_TOOLS = ["get_order", "get_customer_history", "check_refund_policy"] as const;
export type ReplayReadTool = (typeof REPLAY_READ_TOOLS)[number];

/** Read-tool results frozen at decision time, keyed by the id each tool takes. */
export type FixtureBundle = Record<ReplayReadTool, Record<string, ToolEvidenceResult>>;

const KEY: Record<ReplayReadTool, string> = { get_order: "orderId", get_customer_history: "customerId", check_refund_policy: "orderId" };

/** Answers a replayed read-tool call from the snapshot only; anything not captured is NOT_FOUND, never a live read. */
export function fixtureLookup(bundle: FixtureBundle, tool: ReplayReadTool, args: Record<string, unknown>): ToolEvidenceResult {
  const id = String(args[KEY[tool]] ?? "");
  return (
    bundle[tool]?.[id] ?? {
      status: "NOT_FOUND",
      message: `${KEY[tool]} ${id} is not in the captured decision snapshot.`,
      evidenceRefs: [],
      limitations: ["Replay answers only from data captured when the original decision was made."],
    }
  );
}
