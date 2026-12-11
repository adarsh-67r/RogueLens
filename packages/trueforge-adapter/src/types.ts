// SDK-free types. Domain code depends on these, never on @truefoundry/trueforge-sdk.

/** Event types the adapter understands (TrueForge 0.188.0). Anything else becomes RAW_UNKNOWN_<type>. */
export const KNOWN_EVENT_TYPES = [
  "turn.created",
  "turn.update",
  "turn.done",
  "thread.created",
  "thread.done",
  "thread.switch_model",
  "thread.context_compaction_started",
  "thread.context_compaction_finished",
  "model.message",
  "model.message.delta",
  "tool.approval_required",
  "tool.response",
  "tool.response_required",
  "mcp.initialize",
  "mcp.auth_required",
  "sandbox.created",
  "user.tool_approval",
  "user.tool_approval_policy",
  "user.tool_response",
  "user.mcp_auth_continue",
] as const;
export type KnownEventType = (typeof KNOWN_EVENT_TYPES)[number];

export interface NormalizedToolCall {
  id: string;
  name: string;
  /** MCP server name, or null for TrueForge system tools (sub-agents, memory, ...). */
  serverName: string | null;
  arguments: string;
}

export interface NormalizedRuntimeEvent {
  /** TrueForge event id; with source = TRUEFORGE this is the dedupe key. */
  sourceEventId: string;
  /** Upstream type, or `RAW_UNKNOWN_<type>` for types this adapter version doesn't know. `roguelens.*` events are ours, not TrueForge's. */
  eventType: KnownEventType | `RAW_UNKNOWN_${string}` | "roguelens.model_fallback";
  threadId: string | null;
  turnId: string | null;
  occurredAt: string;
  /** Set on model.message events that request tool calls. */
  toolCalls?: NormalizedToolCall[];
  /** Set on tool.response / user.tool_approval events. */
  toolCallId?: string;
  /** Set on tool.approval_required: the calls waiting for a human. */
  approvalToolCallIds?: string[];
  /** Set on thread.created / thread.done for sub-agent threads. */
  parent?: { threadId: string; toolCallId: string };
  /** Set on turn.done / thread.done. */
  status?: string;
  /** Original upstream event, unredacted. Redact before persisting. */
  raw: Record<string, unknown>;
}

export interface AgentSpecInput {
  instructions: string;
  /** Fully-qualified model name, `provider/model`, e.g. `groq/llama-3.3-70b-versatile`. */
  model: string;
  modelParams?: { temperature?: number; maxTokens?: number; [k: string]: unknown };
  mcpServers?: {
    name: string;
    enableTools?: string[];
    requireApprovalForTools?: string[];
    preload?: boolean;
  }[];
  /** Skills registered in TrueForge; `preload` inlines the SKILL.md into the prompt. */
  skills?: { name: string; preload?: boolean }[];
  config?: {
    dynamicSubAgents?: { enabled?: boolean };
    memory?: { enabled?: boolean };
    contextManagement?: { compaction?: { enabled?: boolean }; largeToolResponse?: { enabled?: boolean } };
    iterationLimit?: number;
  };
}

export interface TrueForgeAdapter {
  healthCheck(): Promise<{ reachable: boolean; latencyMs: number; error?: string }>;
  /** Either a named agent registered in TrueForge, or an inline spec. */
  createSession(input: {
    agent: { name: string } | { spec: AgentSpecInput };
    metadata?: Record<string, string>;
  }): Promise<{ sessionId: string }>;
  /**
   * mcpHeaders: per-MCP-server headers for every tool call in this turn (keyed by server name).
   * RogueLens uses it to pass trusted identity (x-rogue-*-id) the model can't see or change.
   */
  startTurn(input: {
    sessionId: string;
    prompt: string;
    mcpHeaders?: Record<string, Record<string, string>>;
  }): Promise<{ turnId: string }>;
  /** Live events for a turn. Pass afterEventId to resume after a disconnect. */
  streamTurn(sessionId: string, turnId: string, afterEventId?: string): AsyncIterable<NormalizedRuntimeEvent>;
  /** Persisted events, oldest first, after an optional cursor (event id). */
  readEvents(sessionId: string, turnId: string, afterEventId?: string): Promise<NormalizedRuntimeEvent[]>;
  respondToToolApproval(input: {
    sessionId: string;
    turnId: string;
    threadId: string;
    toolCallId: string;
    approved: boolean;
    reason?: string;
  }): Promise<void>;
  /** TrueForge cancels at session level: this stops the session's running turn. */
  cancel(sessionId: string): Promise<void>;
}
