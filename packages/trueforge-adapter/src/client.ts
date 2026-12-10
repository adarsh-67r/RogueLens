import { isEventDelta, mergeEventDelta, TrueForge, type TrueForgeApi } from "@truefoundry/trueforge-sdk";
import { mapEvent } from "./event-mapper";
import type { AgentSpecInput, NormalizedRuntimeEvent, TrueForgeAdapter } from "./types";

export interface AdapterOptions {
  baseUrl?: string;
  /** Only needed when the TrueForge server has OIDC login on. Local mode has none. */
  token?: string;
  timeoutInSeconds?: number;
}

function toSdkSpec(spec: AgentSpecInput): TrueForgeApi.AgentSpec {
  return {
    instructions: spec.instructions,
    model: { type: "fixed", name: spec.model, params: spec.modelParams },
    mcpServers: spec.mcpServers,
    skills: spec.skills,
    config: spec.config,
  };
}

export function createSdkClient(opts: AdapterOptions = {}) {
  return new TrueForge({
    baseUrl: opts.baseUrl ?? process.env.TRUEFORGE_BASE_URL ?? "http://localhost:8790",
    token: opts.token ?? (process.env.TRUEFORGE_TOKEN || undefined),
    timeoutInSeconds: opts.timeoutInSeconds ?? 120,
  });
}

export function createTrueForgeAdapter(opts: AdapterOptions = {}): TrueForgeAdapter {
  const client = createSdkClient(opts);

  return {
    async healthCheck() {
      const started = performance.now();
      try {
        await client.server.getCapabilities({ timeoutInSeconds: 5, maxRetries: 0 });
        return { reachable: true, latencyMs: Math.round(performance.now() - started) };
      } catch (err) {
        return {
          reachable: false,
          latencyMs: Math.round(performance.now() - started),
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },

    async createSession({ agent, metadata }) {
      const res = await client.sessions.create({
        agent: "spec" in agent ? { spec: toSdkSpec(agent.spec) } : { name: agent.name },
        metadata,
      });
      return { sessionId: res.data.id };
    },

    async startTurn({ sessionId, prompt, mcpHeaders }) {
      const res = await client.sessions.createTurn(
        sessionId,
        { input: [{ type: "user.message", content: prompt }] },
        // Verified live: TrueForge forwards these on every MCP call in the turn.
        mcpHeaders ? { headers: { "x-tfg-mcp-headers": JSON.stringify(mcpHeaders) } } : undefined,
      );
      return { turnId: res.data.id };
    },

    async *streamTurn(sessionId, turnId, afterEventId) {
      const stream = await client.sessions.subscribeToTurn(sessionId, turnId, afterEventId ? { afterEventId } : {});
      // The stream sends a model.message header, then model.message.delta chunks with the same id.
      // Fold the chunks in and emit one complete model.message, so callers never see partial tool calls.
      let pending: TrueForgeApi.ModelMessageEvent | null = null;
      for await (const event of stream) {
        if (isEventDelta(event)) {
          if (pending) mergeEventDelta(pending, event);
          continue;
        }
        if (pending) {
          yield mapEvent(pending, turnId);
          pending = null;
        }
        if (event.type === "model.message") pending = structuredClone(event);
        else yield mapEvent(event, turnId);
      }
      if (pending) yield mapEvent(pending, turnId);
    },

    async readEvents(sessionId, turnId, afterEventId) {
      const events: NormalizedRuntimeEvent[] = [];
      const page = await client.sessions.listTurnEvents(sessionId, turnId, { limit: 100 });
      for await (const event of page) events.push(mapEvent(event, turnId));
      if (!afterEventId) return events;
      const i = events.findIndex((e) => e.sourceEventId === afterEventId);
      return i === -1 ? events : events.slice(i + 1);
    },

    async respondToToolApproval({ sessionId, turnId, threadId, toolCallId, approved, reason }) {
      await client.sessions.createTurnEvents(sessionId, turnId, {
        events: [
          {
            type: "user.tool_approval",
            threadId,
            toolCallId,
            approval: approved ? { status: "allow" } : { status: "deny", reason },
          },
        ],
      });
    },

    async cancel(sessionId) {
      await client.sessions.cancel(sessionId, {});
    },
  };
}
