// docs/architecture.md §8.3: every MCP tool returns a ToolEvidenceResult.
export type ToolStatus = "OK" | "DENIED" | "PENDING" | "ERROR" | "NOT_FOUND";

export interface ToolEvidenceResult<T = unknown> {
  status: ToolStatus;
  data?: T;
  /** Why the call was denied or failed, e.g. TOOL_BLOCKED, CONTROL_STATE_UNAVAILABLE. */
  code?: string;
  message?: string;
  evidenceRefs: string[];
  limitations?: string[];
}
