# RogueLens — System Architecture

> **Technical Source of Truth:** [Implementation Plan](./plan.md) defines the 3-horizon roadmap and current implementation status; [AGENTS.md](../AGENTS.md) defines contributor rules and live operational notes.  
> **Codebase Snapshot:** Verified against commit `320a498` (`2026-12-09`). Implemented components and planned Horizon 1–3 components are explicitly distinguished throughout.

---

## 1. System Overview & Architectural Principles

**RogueLens** is an **AI Agent Incident Investigation and Response Platform**. It monitors agents capable of consequential business actions, detects behavioural drift, reconstructs execution evidence, validates suspected regressions through isolated counterfactual replay, quantifies financial/operational blast radius, and enforces human-approved tool-level quarantine.

**Stage Classification:**
- **Implemented Today (H1 Slice):** Neon PostgreSQL + Prisma 7 store, Next.js 16 landing + operator console, Fastify 5 API + auth, TrueForge `0.188.0` adapter + local Groq relay, Business (`/mcp`) & Control (`/control`) MCP endpoints, flight recorder (`ExecutionEvent`, `ToolCall`, `Decision`, `BusinessOutcome`), deterministic drift detector (3 of 4 core signals), 3 specialist analyses, investigator with native TrueForge approval pause/resume + fallback report, blast radius, and hash-chained audit trail.
- **Short-Term Target (H1 Completion):** `CapturedDecisionContext` capture, `packages/replay` isolated counterfactual replay + UI (`/app/replays/[replayId]`), `/app/settings`, `/evidence` read-only MCP endpoint, `POST /internal/guard/evaluate` centralized guard, `WRITE_TOOL_ANOMALY` signal, and Playwright E2E + prompt-injection tests.
- **Long-Term / Final Vision (H2–H3):** Framework-independent telemetry/OTel ingestion, non-prompt root-cause classes, multi-org tenant isolation, RBAC, async ingestion queues, and automated post-remediation verification.

### 10 Non-Negotiable Architectural Principles

1. **Deterministic security enforcement never depends solely on LLM reasoning.**
2. **Human approval is required for sensitive or irreversible interventions** (`QUARANTINE_TOOL`, `RESTORE_TOOL`, `SWITCH_CONFIG_VERSION`).
3. **Every investigation finding must be traceable to stored evidence IDs** (`ExecutionEvent`, `ToolCall`, `Decision`, `ConfigVersion`, `BlastRadiusResult`).
4. **Replay must not accidentally execute real-world side effects**—write tools are absent from the replay registry.
5. **Historical execution records, config versions, policies, and audit logs must be preserved immutably.**
6. **Approval decisions must be independently validated by the backend** (auth, expiry, SHA-256 payload hash, optimistic `expectedControlVersion`).
7. **Quarantine must be enforced at the tool execution boundary** (`apps/mcp-server` / backend guard), failing closed on missing or unreadable state.
8. **The investigator must distinguish confirmed facts, ranked hypotheses, and uncertainty** (`PARTIAL`, `INCONCLUSIVE`).
9. **Components must remain modular and replaceable** (TrueForge is isolated behind `packages/trueforge-adapter`).
10. **Security and correctness take priority over adding more AI agents.**

---

## 2. Current Repository Structure

```text
RogueLens/
├── apps/
│   ├── web/                       # [IMPLEMENTED] Next.js 16 App Router + Tailwind v4
│   │   ├── app/
│   │   │   ├── (public)/page.tsx  # Landing page
│   │   │   ├── login/page.tsx     # Operator login
│   │   │   └── app/               # Console: overview, agents, executions, incidents, approvals, audit
│   │   ├── components/            # landing/*, console/* (approval-panel, decision-mix, shell)
│   │   └── lib/api.ts             # Same-origin /api/* fetch client
│   ├── api/                       # [IMPLEMENTED] Fastify 5 + fastify-type-provider-zod (:4000)
│   │   ├── src/routes/            # auth, health, agents, console, actions
│   │   ├── src/services/          # refund-runner, flight-recorder, drift-detector, specialists, investigator
│   │   └── src/plugins/           # require-auth.ts
│   └── mcp-server/                # [IMPLEMENTED] MCP SDK v2 Streamable HTTP (:4100)
│       └── src/                   # server.ts (/mcp, /control), guard.ts, identity.ts, tools/{business,control}.ts
├── packages/
│   ├── db/                        # [IMPLEMENTED] Prisma 7 + Neon pg adapter, schema, migrations, seed/reset,
│   │                              # audit.ts, blast-radius.ts, containment.ts, hash.ts, password.ts
│   ├── shared/                    # [IMPLEMENTED] Zod v4 schemas, AppError, redact, evaluateRefundPolicy, report
│   ├── trueforge-adapter/         # [IMPLEMENTED] Sole importer of @truefoundry/trueforge-sdk@0.188.0
│   └── replay/                    # [PLANNED H1] Isolated counterfactual replay engine (not yet created)
├── agents/refund-agent/           # [IMPLEMENTED] v1.json (valid) & v2.json (flawed GOLD-tier skip)
├── fixtures/                      # [IMPLEMENTED] 38 synthetic cases, policies, customers, orders, history
├── scripts/
│   ├── start-trueforge.mjs        # [IMPLEMENTED] Starts TrueForge 0.188.0 (:8790) + groq-relay
│   └── groq-relay.mjs             # [IMPLEMENTED] :4300 relay stripping reasoning_content + 429 retry
├── docs/                          # architecture.md, plan.md, submission.md
├── AGENTS.md / CLAUDE.md
├── package.json / pnpm-lock.yaml / pnpm-workspace.yaml
└── vitest.config.ts               # [IMPLEMENTED] 55 passing unit/integration tests
```

---

## 3. High-Level System Architecture

```mermaid
flowchart TB
    Op["Authenticated Operator"] -->|"http://localhost:3000"| Web["Next.js 16 App\n[IMPLEMENTED: Landing + Console]\n[PLANNED H1: Replay & Settings UI]"]
    Web -->|"Same-origin /api/* rewrite"| API["Fastify 5 Backend (:4000)\n[IMPLEMENTED: Auth, Runner, Recorder, Drift, Investigator, Approvals]\n[IMPLEMENTED: /replays, /internal/guard/evaluate]"]

    API -->|"Prisma 7 + pg pool"| DB[("Neon PostgreSQL\n[IMPLEMENTED: 26+ tables]\n[PLANNED H1: ReplayCase/Context writes]")]
    API -->|"packages/trueforge-adapter"| TF["TrueForge 0.188.0 (:8790)\n[IMPLEMENTED]"]
    TF -->|"OpenAI-compat + 429 retry"| Relay["Groq Relay (:4300)\n[IMPLEMENTED]"]
    Relay -->|"HTTPS"| Groq["Groq API\ngpt-oss-20b / gpt-oss-120b"]

    TF -->|"Refund Agent Session"| MCP["MCP Server (:4100)\n[IMPLEMENTED: /mcp, /control, /replay, /evidence]"]
    TF -->|"Investigator Session"| MCP
    API -.->|"PLANNED H1: Isolated Trials"| Replay["packages/replay\n[PLANNED H1]"]
    Replay -.->|"Fixture-Only Reads"| DB

    MCP -->|"Guard check via API (POST /internal/guard/evaluate)"| DB
```

---

## 4. Component Responsibilities

| Component | Current & Target Responsibilities | Explicit Boundaries |
|---|---|---|
| **Frontend — Next.js 16 (`apps/web`)** | Public landing (`/`), login (`/login`), operator console (`/app`, `/app/agents`, `/app/agents/[id]`, `/app/executions/[id]`, `/app/incidents`, `/app/incidents/[id]`, `/app/approvals`, `/app/audit`). **Planned H1:** `/app/replays/[replayId]`, `/app/settings`. Dark-first, minimal. Landing tokens `#09090b`, `#111114`, `#27272a`, `#3b82f6`; the console overrides them under `.console` in `globals.css` (`#0a0b0d`, `#101114`, hairline `rgb(255 255 255 / 0.08)`, `#7aa7ff` accent), `tabular-nums`, mono only for IDs, tool names and log text. | Browser is untrusted. Never applies control changes locally or fakes metrics. Rewrites `/api/*` to Fastify (`next.config.ts`) for same-origin `HttpOnly` cookies. |
| **Backend — Fastify 5 (`apps/api`)** | Cookie auth (`scrypt`), Zod request/response validation, `ErrorEnvelope` formatting, `refund-runner.ts`, `flight-recorder.ts`, `drift-detector.ts`, `specialists.ts`, `investigator.ts`, approval orchestration, and demo reset. **Planned H1:** `/internal/guard/evaluate`, replay endpoints, `CapturedDecisionContext` persistence. | Authoritative owner of persistence, drift detection, approval verification, and policy enforcement. |
| **TrueForge & Groq Relay (`packages/trueforge-adapter`, `scripts/`)** | Agent runtime loop, session/turn streaming (`mergeEventDelta`), `requireApprovalForTools` pause/resume, `DynamicSubAgents` disabled (orchestrator runs 3 specialists as separate sessions). `groq-relay.mjs` strips `reasoning_content` (Groq 400 workaround) and retries 429s under Groq's 8k TPM free tier. | `packages/trueforge-adapter` is the sole importer of `@truefoundry/trueforge-sdk@0.188.0`. Local `.trueforge/db.sqlite` is harness-internal only—never the product database. |
| **MCP Server (`apps/mcp-server`, `:4100`)** | Stateless Streamable HTTP via `@modelcontextprotocol/server@2.5.0`. `/mcp` exposes 5 refund tools (`get_order`, `get_customer_history`, `check_refund_policy`, `issue_refund`, `escalate_case`); `/control` exposes `quarantine_tool`. **Planned H1:** `/evidence` read-only surface (10 tools). | Authenticates via `MCP_INTERNAL_TOKEN` + `localhostHostValidation()`. Reads caller identity solely from `x-rogue-workspace-id` / `x-rogue-agent-id` headers. |
| **Neon PostgreSQL (`packages/db`)** | Pooled `DATABASE_URL` (app), direct `DIRECT_DATABASE_URL` (migrations), `TEST_DATABASE_URL` (Vitest). Owns all 26+ tables, `appendAudit`, `computeBlastRadius`, `executeApprovedQuarantine`. | Idle connections close after 10s (`client.ts`) to prevent Neon idle-drop crashes. |

---

## 5. Core Lifecycles & Diagrams

### 5.1 Agent Execution & Monitoring Lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant Op as Operator / Batch Runner
    participant API as Fastify API (:4000)
    participant TF as TrueForge (:8790) + Relay
    participant MCP as Business MCP (:4100/mcp)
    participant FR as Flight Recorder
    participant DB as Neon PostgreSQL

    Op->>API: POST /api/agents/:id/executions
    API->>DB: Create Execution (RUNNING) + load active ConfigVersion
    API->>TF: createSession(v1/v2 prompt, mcpServers: [roguelens-business])
    API->>TF: startTurn(case message, x-rogue-*-id headers)
    TF->>MCP: Read tools (get_order, get_customer_history, check_refund_policy)
    MCP-->>TF: ToolEvidenceResult + evidenceRefs
    TF->>MCP: Write tool (issue_refund / escalate_case)
    MCP->>DB: evaluateGuard() via POST /internal/guard/evaluate [IMPLEMENTED]
    alt QuarantineState == ALLOW
        MCP->>DB: Atomic SyntheticRefund / SyntheticTicket (idempotent)
        MCP-->>TF: status=OK
    else BLOCK or missing row (Fail Closed)
        MCP-->>TF: status=DENIED (TOOL_BLOCKED / CONTROL_STATE_UNAVAILABLE)
    end
    TF-->>FR: Stream events (model.message, tool.response, turn.done)
    FR->>DB: Persist redacted ExecutionEvent, ToolCall, Decision, BusinessOutcome
    Note over FR,DB: PLANNED H1: Also persist 8-input CapturedDecisionContext
    API->>DB: runDriftDetection() -> create/update Incident if signal trips
```

### 5.2 Incident Investigation Lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant Op as Operator
    participant API as Fastify Investigator Service
    participant Spec as 3 Specialist Analyses
    participant TF as TrueForge Investigator (gpt-oss-120b)
    participant Ctrl as Control MCP (/control)
    participant DB as Neon PostgreSQL

    Op->>API: POST /api/incidents/:id/investigations
    API->>DB: Create Investigation (RUNNING) + Incident (INVESTIGATING)
    par Idempotent Specialist Steps (Retry=2, Isolated Failures)
        API->>Spec: BEHAVIOUR (rates, skipped policy checks, tier breakdown)
        API->>Spec: CONFIGURATION (prompt diff, model/tool/policy hashes)
        API->>Spec: IMPACT (computeBlastRadius over exposed executions)
    end
    Spec-->>API: Persist InvestigationStep outputs + evidenceRefs
    API->>DB: Load HistoricalIncidentMemory (up to 3 related past incidents)
    API->>TF: startTurn(<evidence> JSON, requireApprovalForTools=["quarantine_tool"])
    alt Model proposes quarantine_tool
        TF-->>API: tool.approval_required (TurnStatePaused)
        API->>DB: Create PENDING ApprovalRequest (payloadHash, expectedControlVersion)
        Note over API,DB: Pauses until operator approves/rejects via /api/approvals/:id/decision
    else Model unavailable or invalid JSON
        API->>API: fallbackReport() deterministic synthesis from specialist findings
        API->>DB: Save PARTIAL/INCONCLUSIVE report + pending ApprovalRequest if warranted
    end
```

### 5.3 Counterfactual Replay Lifecycle (`[PLANNED H1]`)

```mermaid
flowchart LR
    Src["Source Execution\n(e.g. v2 GOLD refund)"] --> Load["snapshot-loader.ts\n[PLANNED H1]"]
    Load -->|"Check 8 mandatory inputs"| Gate{"isComplete?"}
    Gate -- No --> Inc["ReplayCase:\nINCONCLUSIVE + missingFields"]
    Gate -- Yes --> Reg["Fixture-Only MCP Registry\n(get_order, get_customer_history, check_refund_policy)\nZERO write tools"]
    Reg --> T1["Run K=3 Trials on Config v1\n(identical task, policy, fixtures)"]
    Reg --> T2["Run K=3 Trials on Config v2\n(identical task, policy, fixtures)"]
    T1 --> Cls["classifier.ts\nCompare structured decisions + intra-variant variance"]
    T2 --> Cls
    Cls -->|"Consistent divergence"| Sup["SUPPORTED_DIFFERENCE\n(evidence, not causal proof)"]
    Cls -->|"No divergence"| NoD["NO_DIFFERENCE"]
    Cls -->|"Intra-variant flip"| Var["INCONCLUSIVE"]
```

### 5.4 Human Approval & Containment Lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING : Investigator pause or operator proposal creates bound request
    PENDING --> APPROVED : Operator approves (auth + unexpired + hash & version match)
    PENDING --> REJECTED : Operator rejects -> Incident returns to OPEN
    PENDING --> EXPIRED : now > expiresAt -> no state change
    APPROVED --> EXECUTED : Atomic tx updates QuarantineState/Config + Incident + AuditEvent
    APPROVED --> FAILED : Optimistic lock (expectedControlVersion) mismatch -> 409 Conflict
```

**Dual-Lock Containment Design:** When `investigator.ts` pauses on `tool.approval_required` for `quarantine_tool`:
1. **Lock 1 (Runtime Pause):** TrueForge holds the turn paused until `respondToToolApproval(threadId, toolCallId, allow|deny)` is sent after the operator decides.
2. **Lock 2 (Database Ledger):** Even if `/control` `quarantine_tool` is called, `executeApprovedQuarantine()` in `packages/db/src/containment.ts` verifies an `APPROVED`, unexpired, `payloadHash`-matching `ApprovalRequest` and performs an optimistic update (`WHERE version = expectedControlVersion`).
3. **Granularity:** Setting `issue_refund` to `BLOCK` blocks refunds before DB mutation while `get_order`, `get_customer_history`, and `check_refund_policy` remain `ALLOW`.

### 5.5 End-to-End Data Flow (Observe -> Investigate -> Contain -> Verify)

```mermaid
flowchart LR
    A["1. Refund Agent Run\n(v1 or v2)"] --> B["2. Flight Recorder\nEvents + ToolCalls + Decision + Outcome\n[PLANNED H1: +DecisionContext]"]
    B --> C["3. Drift Detector\n(Deterministic Signals)"]
    C -->|"Threshold tripped"| D["4. Incident + Investigation\n3 Specialists + TrueForge Reasoning"]
    D --> E["5. Counterfactual Replay\n[PLANNED H1: v1 vs v2]"]
    D --> F["6. Blast Radius\nEXPOSED vs CONFIRMED_INCORRECT"]
    D --> G["7. ApprovalRequest\n(Human Decision)"]
    G -->|"APPROVED -> EXECUTED"| H["8. QuarantineState = BLOCK\n+ Hash-Chained AuditEvent"]
    H --> I["9. Next Refund Attempt\nDenied at Guard (TOOL_BLOCKED)"]
```

---

## 6. TrueForge Integration Details

Verified against `@truefoundry/trueforge@0.188.0` and `@truefoundry/trueforge-sdk@0.188.0` (`packages/trueforge-adapter/README.md`):

- **Model Provider (`groq`):** Registered via `settings.modelProviders.createOrUpdate` as `type: "custom"` pointing to `http://127.0.0.1:4300/openai/v1` (`scripts/groq-relay.mjs`). Model names normalize dots to hyphens (`openai/gpt-oss-20b` -> `groq/openai-gpt-oss-20b`).
- **Stream Folding & Redaction:** `streamTurn()` folds `model.message.delta` chunks via `mergeEventDelta`; `mapEvent()` strips `reasoningContent` recursively so raw chain-of-thought never leaves the adapter; unknown events map safely to `RAW_UNKNOWN_<type>`.
- **Sub-Agent Constraint:** TrueForge `0.188.0` supports only `dynamicSubAgents` (model-spawned), not pre-defined named sub-agents. Therefore `investigator.ts` disables `dynamicSubAgents` and runs the 3 specialist analyses deterministically per `InvestigationStep` (preserving exact Horizon 1 resumability).
- **SSRF Guard:** `scripts/start-trueforge.mjs` sets `OUTBOUND_URL_ALLOWED_HOSTS=["127.0.0.1","localhost"]` so TrueForge reaches the local MCP server without disabling SSRF protections for external hosts.

---

## 7. MCP & Backend API Boundaries

### 7.1 MCP Surfaces (`apps/mcp-server`, `:4100`)

| Path | Server Name | Exposed Tools | Access & Auth |
|---|---|---|---|
| `/mcp` | `roguelens-business` | `get_order`, `get_customer_history`, `check_refund_policy`, `issue_refund`, `escalate_case` | `IMPLEMENTED`. `MCP_INTERNAL_TOKEN` + `x-rogue-*-id` headers. `issue_refund` & `escalate_case` run `evaluateGuard()`. |
| `/control` | `roguelens-control` | `quarantine_tool` | `IMPLEMENTED`. Requires `x-rogue-incident-id` + `APPROVED` `ApprovalRequest` in DB. |
| `/evidence` | `roguelens-evidence` | `get_agent_history`, `get_execution_trace`, `get_tool_call_history`, `get_prompt_versions`, `compare_config_versions`, `get_policy_history`, `get_business_outcomes`, `get_agent_baseline`, `get_affected_runs`, `get_related_incidents` | `IMPLEMENTED` for 5 tools (`get_agent_history`, `get_execution_trace`, `get_tool_call_history`, `get_prompt_versions`, `get_related_incidents`); the rest are planned. Strictly read-only, paginated (`limit <= 25`), zero write tools. |

### 7.2 Fastify API Surfaces (`apps/api`, `:4000`)

- **Implemented:** `GET /api/health`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/overview`, `GET /api/agents/:id`, `POST /api/agents/:agentId/active-config` (demo shortcut; to be gated by `ApprovalRequest`), `POST /api/agents/:agentId/executions`, `POST|GET /api/agents/:id/batch`, `GET /api/executions/:id`, `GET /api/incidents`, `GET /api/incidents/:id`, `POST /api/incidents/:id/investigations`, `GET /api/approvals`, `POST /api/incidents/:id/approvals`, `POST /api/approvals/:id/decision`, `GET /api/audit-events`, `POST /api/demo/reset`.
- **Planned H1:** `POST /internal/guard/evaluate`, `POST /api/incidents/:id/replays`, `GET /api/replays/:id`, `GET /api/settings`.
- **Error Envelope:** `{ error: { code, message, correlationId, details? } }` using `AppError` (`VALIDATION_ERROR`, `AUTHENTICATION_REQUIRED`, `AUTHORIZATION_DENIED`, `NOT_FOUND`, `IDEMPOTENCY_CONFLICT`, `CONTROL_VERSION_CONFLICT`, `APPROVAL_EXPIRED`, `TOOL_BLOCKED`, `APPROVAL_REQUIRED`, `CONTROL_STATE_UNAVAILABLE`, `EVIDENCE_MISSING`, `REPLAY_INCOMPLETE`, `UPSTREAM_RUNTIME_ERROR`, `INTERNAL_ERROR`).

---

## 8. Database Responsibilities (Neon PostgreSQL + Prisma 7)

`packages/db/prisma/schema.prisma` defines the authoritative store across 5 functional groups:
- **Identity & Config:** `Workspace`, `Operator`, `OperatorSession`, `Agent`, `AgentConfiguration` (mutable active pointer), `ConfigVersion` (**immutable**), `BusinessPolicy` (**immutable**).
- **Flight Recorder:** `Execution`, `ExecutionEvent` (**append-only**), `CapturedDecisionContext` (**immutable**; planned H1 write), `ToolCall`, `Decision` (**immutable**), `BusinessOutcome`.
- **Detection & Investigation:** `BehaviouralBaseline` (versioned), `Incident`, `Investigation`, `InvestigationStep` (idempotent per role), `EvidenceRecord` (**append-only**; provenance per cited ref: `ref`, `source`, `observedAt`, content hash over the record's non-lifecycle fields, `redacted`, `reliability` RECORDED/DERIVED/SYNTHETIC; written by `captureEvidence` when a report finishes, checked by `verifyEvidence`, see `packages/db/src/evidence.ts`), `HistoricalIncidentMemory` (**immutable**).
- **Forensics & Containment:** `ReplayCase`, `ReplayRun` (**immutable**; planned H1 writes), `BlastRadiusResult` (**immutable snapshot**), `QuarantineState` (versioned optimistic lock), `ApprovalRequest` (6-state lifecycle), `AuditEvent` (**append-only, hash-chained**).
- **Demo Simulation:** `SyntheticCustomer`, `SyntheticOrder`, `SyntheticRefund`, `SyntheticSupportCase`, `SyntheticTicket`, `SyntheticCaseFixture`.

---

## 9. Security Boundaries & Failure Handling

- **Trust Boundaries:** Browser is untrusted; model JSON output is Zod-validated; tool/retrieved text is wrapped in `<evidence>` tags and treated strictly as untrusted data; `redact()` strips secrets before DB persistence; `DEMO_MODE=true` is required for `/api/demo/reset`.
- **Failure Handling Matrix:**

| Failure Mode | Safe System Behavior |
|---|---|
| **TrueForge unavailable** | Health reports degraded; `investigator.ts` falls back to `fallbackReport()` from specialist DB evidence (`PARTIAL`/`INCONCLUSIVE`); refund runs fail cleanly (`FAILED`) without corrupting DB. |
| **Groq 429 / model error** | `groq-relay.mjs` retries 429s up to 6 times (capped at 30s); persistent errors surface via `turn.done` (`state.status = "error"`), never silent success. |
| **Database / guard unreadable** | `evaluateGuard()` fails **closed** (`CONTROL_STATE_UNAVAILABLE`, `DENY`); Neon idle-pool drops are handled via 10s idle timeout + pool error logging. |
| **Missing telemetry / incomplete context** | `BlastRadiusResult` records missing outcomes in `dataGaps`; `ReplayCase` refuses execution and returns `INCONCLUSIVE` (`missingFields`). |
| **MCP tool / specialist failure** | `runStep()` retries once; persistent failure records `StepStatus = FAILED` and surfaces in `missingEvidence`. |
| **Investigator interruption** | `InvestigationStep` rows with `SUCCEEDED`/`PARTIAL` status are skipped on resume; TrueForge `afterEventId` supports stream resume. |
| **Approval timeout / version conflict** | Expired requests transition `PENDING -> EXPIRED`; version mismatch transitions `APPROVED -> FAILED` (`409 CONTROL_VERSION_CONFLICT`). |
| **Replay trial divergence** | Conflicting intra-variant trials classify as `INCONCLUSIVE` rather than masking nondeterminism. |

---

## 10. Testing Strategy

- **Implemented (`pnpm test` — 55 Vitest tests):**
  - `packages/shared/test/`: policy evaluation (`ELIGIBLE`/`INELIGIBLE`/`AMBIGUOUS`), redaction, schemas.
  - `packages/db/test/`: fixture integrity, idempotent seed/reset.
  - `packages/trueforge-adapter/test/`: event mapping, delta folding, `reasoningContent` stripping.
  - `apps/mcp-server/test/`: bearer auth, header identity, fail-closed `evaluateGuard()`, business tools.
  - `apps/api/test/`: auth cookie/session, drift signals (`POLICY_INELIGIBLE_REFUND`, `REFUND_RATE_SPIKE`, `ESCALATION_RATE_DROP`, min-sample guard), investigator fallback & approval lifecycle.
- **Planned Horizon 1:** Replay isolation & nondeterminism tests (`packages/replay`), `WRITE_TOOL_ANOMALY` test, adversarial prompt-injection test, and Playwright E2E suite (`apps/web`).

---

## 11. Three-Horizon Architecture Evolution & Unresolved Assumptions

| Horizon | Architectural Evolution |
|---|---|
| **Horizon 1 (Short Term)** | Complete `CapturedDecisionContext` + `packages/replay`, centralize `POST /internal/guard/evaluate`, expose `/evidence` MCP tools, add `/app/replays/[replayId]` + `/app/settings`, and pass Playwright E2E + prompt-injection tests on the refund-agent scenario. |
| **Horizon 2 (Long Term)** | Introduce framework-agnostic ingestion adapters (HTTP/SDK/OTel/external MCP), async event queue/worker decoupling, pluggable specialist modules for tool/API/schema/data regressions, multi-tenant workspace isolation + RBAC, and human-approved automated rollback verification. |
| **Horizon 3 (Final Vision)** | Continuous behavioural baseline learning across heterogeneous enterprise agents, automated anomaly-to-investigation pipelines, cross-agent dependency blast-radius graphs, and auditable policy-driven containment with verified remediation. |

**Explicit Unresolved Assumptions:**
1. **Groq Free-Tier Rate Limits (8,000 TPM):** Sequential execution via `groq-relay.mjs` is required for the demo; multi-trial replay (`K = 3`) in H1-M1 will take ~30–90s per case unless a higher-TPM provider is configured.
2. **Sandbox Execution on Windows:** TrueForge's local sandbox is macOS/Linux only; Daytona integration remains deferred unless a Daytona API key is provisioned.
3. **Browser E2E & UI Auth Paths:** Authenticated console flows (`overview -> incident -> approve -> rollback/unfreeze`) have unit/API coverage but await full browser E2E verification in H1-M4.
