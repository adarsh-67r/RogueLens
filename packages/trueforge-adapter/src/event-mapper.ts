import { KNOWN_EVENT_TYPES, type KnownEventType, type NormalizedRuntimeEvent, type NormalizedToolCall } from "./types";

const KNOWN = new Set<string>(KNOWN_EVENT_TYPES);
type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : null);

function toolCalls(raw: Raw): NormalizedToolCall[] | undefined {
  if (!Array.isArray(raw.toolCalls)) return undefined;
  return (raw.toolCalls as Raw[]).map((c) => {
    const fn = (c.function ?? {}) as Raw;
    const info = (c.toolInfo ?? {}) as Raw;
    return {
      id: String(c.id),
      name: String(info.name ?? fn.name ?? "unknown"),
      serverName: info.type === "mcp" ? String(info.serverName) : null,
      arguments: typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments ?? {}),
    };
  });
}

/** Removes model reasoning at any depth: raw chain-of-thought is never stored (architecture invariant). */
function stripReasoning(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripReasoning);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).filter(([k]) => k !== "reasoningContent").map(([k, v]) => [k, stripReasoning(v)]),
    );
  }
  return value;
}

/** Never throws: malformed or unknown events are kept as RAW_UNKNOWN_<type> (architecture §5.2). */
export function mapEvent(input: unknown, turnId: string | null = null): NormalizedRuntimeEvent {
  const raw = (input && typeof input === "object" ? stripReasoning(input) : { value: input }) as Raw;
  const type = str(raw.type) ?? "missing_type";
  const known = KNOWN.has(type);
  const event: NormalizedRuntimeEvent = {
    sourceEventId: str(raw.id) ?? `missing:${type}:${str(raw.createdAt) ?? Date.now()}`,
    eventType: known ? (type as KnownEventType) : `RAW_UNKNOWN_${type}`,
    threadId: str(raw.threadId),
    turnId: str(raw.turnId) ?? turnId,
    occurredAt: str(raw.createdAt) ?? new Date().toISOString(),
    raw,
  };
  if (!known) return event;

  // tool.approval_required carries only {id, sourceEventId} refs, not full calls.
  const calls = type === "tool.approval_required" ? undefined : toolCalls(raw);
  if (calls?.length) event.toolCalls = calls;
  const toolCallId = str(raw.toolCallId);
  if (toolCallId) event.toolCallId = toolCallId;
  if (type === "tool.approval_required" && Array.isArray(raw.toolCalls)) {
    event.approvalToolCallIds = (raw.toolCalls as Raw[]).map((c) => String(c.id));
  }
  const parent = raw.parent as Raw | undefined;
  if (parent && str(parent.threadId) && str(parent.toolCallId)) {
    event.parent = { threadId: String(parent.threadId), toolCallId: String(parent.toolCallId) };
  }
  const state = raw.state as Raw | undefined;
  if (state && str(state.status)) event.status = String(state.status);
  return event;
}
