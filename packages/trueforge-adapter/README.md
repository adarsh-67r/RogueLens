# @rogue-agent/trueforge-adapter

The only package that imports `@truefoundry/trueforge-sdk`. Everything else uses `TrueForgeAdapter` and
`NormalizedRuntimeEvent` from `src/types.ts`.

## Verified compatibility (2026-12-09)

| Item | Version / value |
|---|---|
| TrueForge server | `@truefoundry/trueforge@0.188.0` (standalone mode, SQLite, auth off) |
| SDK | `@truefoundry/trueforge-sdk@0.188.0` (pinned) |
| Node | 24.15.0 (server needs >= 22.14) |
| OS | Windows 11 |

Start the server from the repo root (data stays in the gitignored `.trueforge/` folder):

```sh
SQLITE_PATH="$(pwd -W)/.trueforge/db.sqlite" npx -y @truefoundry/trueforge@0.188.0   # Git Bash
```

Smoke test: `pnpm --filter @rogue-agent/trueforge-adapter smoke`. It checks health and, if `GROQ_API_KEY`
is set, registers Groq and runs one turn, saving the raw stream to `.trueforge/smoke-events.jsonl`.

## What was checked against the live server

- `server.getCapabilities` works as the health probe (~60 ms locally).
- **Groq:** there's no built-in provider, so it's registered with `settings.modelProviders.createOrUpdate` as
  `type: "custom"`, `baseUrl: https://api.groq.com/openai/v1`. Model **names** must match
  `[a-z0-9-]` (dots are rejected), so `llama-3.3-70b-versatile` is registered as
  `llama-3-3-70b-versatile` (`toResourceName`) and referenced as `groq/llama-3-3-70b-versatile`.
  The `modelId` sent to Groq keeps the dots.
- `sessions.create` accepts an inline agent spec (`{ spec }`), so agents don't have to be pre-registered.
- `sessions.createTurn` returns at once with the turn `running`; `subscribeToTurn` then streams from
  `turn.created` to `turn.done`. Verified end to end. With a placeholder key, Groq's 401 came back
  as `turn.done` with `state.status = "error"` and the message, not as an exception, so model failures
  must be read from `turn.done`.
- **Real Groq turn verified** with `openai/gpt-oss-20b` → `groq/openai-gpt-oss-20b`, reply `ready`. Groq has retired
  the Llama 3.x models (`llama-3.3-70b-versatile` returns 404); the available tool-capable models are
  `openai/gpt-oss-20b` and `openai/gpt-oss-120b` (131k context).
- The streamed `model.message` is only a header; text and tool calls arrive in `model.message.delta`
  chunks with the same `id`. `streamTurn` folds them in with the SDK's `mergeEventDelta` and emits one
  complete `model.message` (deltas are never emitted).
- gpt-oss returns `reasoningContent`. `mapEvent` strips it at every depth, so raw chain-of-thought never
  leaves the adapter.
- `listTurnEvents` returns only persisted events (`turn.created`, `turn.done` here): an empty streamed
  `model.message` was not persisted. The flight recorder (Phase 4) must ingest from the stream and use
  `readEvents` only to backfill after a disconnect.

## Capabilities found in the SDK types (not yet exercised live)

| Need | TrueForge 0.188.0 mechanism |
|---|---|
| Tool Approval | `mcpServers[].requireApprovalForTools` (`@write`, `@destructive`, `@all`, or tool names). The turn pauses (`TurnStatePaused`) and emits `tool.approval_required` with `toolCalls[{id}]`; answer with `createTurnEvents` + `user.tool_approval` `{threadId, toolCallId, approval: {status: "allow" \| "deny", reason}}`. |
| Sub-agents | `config.dynamicSubAgents.enabled` only: the model spawns sub-agents itself (`thread.created` with `parent {threadId, toolCallId}` and `agentInfo.type = "dynamic"`). There are **no named, pre-defined sub-agents**, so the plan's Phase 6 fallback applies: the orchestrator runs the 3 specialists as separate sessions. |
| Memory | `config.memory.enabled` (tools `memory_search` / `memory_add`); needs a memory provider in Settings. |
| Context engineering | `config.contextManagement.compaction` and `.largeToolResponse`; events `thread.context_compaction_started/finished`. |
| MCP | `settings.mcpServers.createOrUpdate` with `type: "remote"`, `url`, `auth: {type: "header", headers}` (`registerRemoteMcpServer`). Agents reference servers by name. |
| Sandbox | `config.sandbox` with Daytona. **The local sandbox fallback is macOS/Linux only**: on Windows, sandboxed code needs a Daytona API key. |
| Resume | `subscribeToTurn(..., { afterEventId })` resumes a stream; `listTurnEvents` pages persisted events. |
| Cancel | `sessions.cancel(sessionId)`: session level, there's no per-turn cancel. |

## Differences from architecture.md §5.1

- `startTurn` has no `configOverrides`: TrueForge fixes config per session, so overrides go in `createSession`.
- `respondToToolApproval` needs `threadId` + `toolCallId` (that's what TrueForge keys approvals by), not an `approvalId`.
- `resumeOrReadEvents` is split into `streamTurn(..., afterEventId)` (live resume) and `readEvents` (persisted).
- `cancelTurn(sessionId, turnId)` became `cancel(sessionId)`.
- `healthCheck` doesn't report a server version (the capabilities endpoint has none).
