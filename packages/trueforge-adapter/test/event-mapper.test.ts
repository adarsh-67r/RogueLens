import { describe, expect, it } from "vitest";
import { mapEvent } from "../src";

describe("mapEvent", () => {
  it("maps a model message with an MCP tool call", () => {
    const e = mapEvent({
      type: "model.message",
      id: "evt_1",
      threadId: "th_1",
      createdAt: "2026-12-09T10:00:00Z",
      toolCalls: [
        {
          id: "call_1",
          type: "function",
          function: { name: "issue_refund", arguments: '{"orderId":"ord_001"}' },
          toolInfo: { type: "mcp", name: "issue_refund", serverName: "business", serverId: "s1" },
        },
      ],
    }, "turn_1");
    expect(e).toMatchObject({
      sourceEventId: "evt_1",
      eventType: "model.message",
      threadId: "th_1",
      turnId: "turn_1",
      toolCalls: [{ id: "call_1", name: "issue_refund", serverName: "business", arguments: '{"orderId":"ord_001"}' }],
    });
  });

  it("captures the calls waiting on a tool approval", () => {
    const e = mapEvent({
      type: "tool.approval_required",
      id: "evt_2",
      threadId: "th_1",
      createdAt: "2026-12-09T10:00:01Z",
      toolCalls: [{ id: "call_1", sourceEventId: "evt_1" }],
    });
    expect(e.approvalToolCallIds).toEqual(["call_1"]);
  });

  it("records sub-agent parentage and final status", () => {
    const e = mapEvent({
      type: "thread.done",
      id: "evt_3",
      threadId: "th_child",
      createdAt: "2026-12-09T10:00:02Z",
      title: "Behaviour specialist",
      parent: { threadId: "th_1", toolCallId: "call_9" },
      state: { status: "done" },
    });
    expect(e.parent).toEqual({ threadId: "th_1", toolCallId: "call_9" });
    expect(e.status).toBe("done");
  });

  it("keeps unknown event types as RAW_UNKNOWN_<type> instead of throwing", () => {
    const raw = { type: "thread.brand_new_thing", id: "evt_4", createdAt: "2026-12-09T10:00:03Z", extra: 1 };
    const e = mapEvent(raw);
    expect(e.eventType).toBe("RAW_UNKNOWN_thread.brand_new_thing");
    expect(e.raw).toEqual(raw);
  });

  it("drops model reasoning at any depth", () => {
    const e = mapEvent({
      type: "turn.done",
      id: "evt_5",
      reasoningContent: "secret thoughts",
      state: { status: "done", output: { content: "ready", reasoningContent: "more thoughts" } },
    });
    expect(JSON.stringify(e.raw)).not.toMatch(/thoughts/);
    expect((e.raw.state as { output: { content: string } }).output.content).toBe("ready");
  });

  it("survives malformed input", () => {
    expect(mapEvent(null).eventType).toBe("RAW_UNKNOWN_missing_type");
    expect(mapEvent("garbage").raw).toEqual({ value: "garbage" });
    expect(mapEvent({ type: "model.message", id: "e", toolCalls: "nope" }).toolCalls).toBeUndefined();
  });
});

import { toResourceName } from "../src";

describe("toResourceName", () => {
  it("turns provider model ids into valid TrueForge names", () => {
    expect(toResourceName("llama-3.3-70b-versatile")).toBe("llama-3-3-70b-versatile");
    expect(toResourceName("openai/gpt-oss-120b")).toBe("openai-gpt-oss-120b");
  });
});
