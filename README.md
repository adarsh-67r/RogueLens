<div align="center">

<img src="apps/web/app/icon.svg" alt="RogueLens Logo" width="56" height="56" />

# RogueLens

**Know why your AI agents fail. Contain the damage. Prove the fix.**

RogueLens is an AI agent reliability and incident response platform that detects abnormal behaviour, investigates failures using traceable evidence, tests fixes through isolated counterfactual replay, and enforces human-approved tool quarantine at the execution boundary.

<p>
  <a href="https://github.com/adarsh-67r/RogueLens/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-18181b?style=flat-square" alt="Apache 2.0 License" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-18181b?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Node-%3E%3D22.14-18181b?style=flat-square" alt="Node 22.14+" />
  <img src="https://img.shields.io/badge/data-synthetic%20only-18181b?style=flat-square" alt="Synthetic Demo Data" />
</p>

<p>
  <a href="#overview">Overview</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#features">Features</a> ·
  <a href="#security-and-limitations">Security</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="#contributing">Contributing</a>
</p>

<p>
  Live Web Pages:
  <a href="https://roguelens.vercel.app">Landing</a> ·
  <a href="https://roguelens.vercel.app/docs">Docs</a> ·
  <a href="https://roguelens.vercel.app/security">Security</a> ·
  <a href="https://roguelens.vercel.app/status">Status</a> ·
  <a href="https://roguelens.vercel.app/app">Console</a>
  <sub><em>(Backend runs on Render free tier and sleeps after 15 idle minutes; first request wakes it.)</em></sub>
</p>

<br />

<img src="docs/assets/roguelens-banner.svg" alt="Find out why your agent went rogue. The v2 refund agent refunds two GOLD cases (case_019, case_023) without a policy check, and RogueLens opens an incident: ₹5,098 refunded against policy." width="100%" />

</div>

---

## Overview

When autonomous AI agents execute tools against business systems—issuing refunds, creating orders, or updating accounts—a subtle prompt edit, model shift, or retry loop can cause repeated errors before anyone notices.

Standard observability dashboards show **what** happened in raw logs, not **why** a regression occurred, which prior runs were exposed, or how to stop only the broken capability without taking the entire agent offline.

RogueLens separates **investigation** from **enforcement**:
- **Deterministic code** owns telemetry persistence, anomaly thresholds, tool-boundary guards, and approval state transitions.
- **Model-driven investigation** correlates evidence across execution traces, configuration diffs, and blast radius—citing stored records and reporting uncertainty explicitly.
- **Human operators** review bounded evidence and explicitly approve every irreversible containment, rollback, or restoration action.

> **Current Implementation Scope:** RogueLens ships a working **Horizon 1 vertical slice** demonstrated through a **synthetic customer-support refund agent** (`v1` compliant vs. `v2` prompt regression) alongside a **scripted external HTTP procurement sample** (`pnpm sample-agent`). It is not yet a multi-tenant, multi-framework production fleet platform.

---

## How it works

RogueLens structures incident response as a nine-stage evidence loop:

1. **Observe** — Capture redacted execution events, tool inputs/outputs, active config snapshots, and full 8-input decision contexts.
2. **Detect** — Evaluate deterministic drift signals and a 10-minute rolling spend circuit breaker without relying on an LLM.
3. **Investigate** — Trigger three parallel specialist analyses (Behaviour, Configuration, Impact) followed by an investigator reasoning pass over read-only evidence.
4. **Reconstruct** — Map exposed runs, affected synthetic orders, financial exposure, and missing outcomes into an immutable blast-radius snapshot.
5. **Experiment** — Re-run captured decision snapshots across versions or single changed factors (`PROMPT_ONLY`, `MODEL_ONLY`, `PARAMS_ONLY`, `TOOLS_ONLY`) in an isolated, write-free replay environment.
6. **Approve** — Require an authenticated human decision bound by a SHA-256 payload hash, expiry window, and optimistic control-version lock.
7. **Contain** — Quarantine only the risky write tool (`issue_refund = BLOCK`) at the trusted boundary while read-only tools remain operational.
8. **Verify** — Confirm blocked attempts return `TOOL_BLOCKED` and evaluate candidate fixes against regression and held-out snapshots before rolling back.
9. **Learn** — Export a deterministic markdown postmortem and retain resolved incident summaries as workspace memory for future investigations.

---

## Features

All capabilities below reflect verified code in the repository; partially implemented or unbuilt items are noted explicitly.

### Detection and behavioural monitoring
- **Flight recorder (`apps/api/src/services/flight-recorder.ts`):** Persists ordered, secret-redacted `ExecutionEvent`, `ToolCall`, `Decision`, `BusinessOutcome`, and immutable `CapturedDecisionContext` rows.
- **Seven deterministic signals (`apps/api/src/services/drift-detector.ts`):** `POLICY_INELIGIBLE_REFUND`, `REFUND_RATE_SPIKE`, `ESCALATION_RATE_DROP`, `WRITE_TOOL_ANOMALY` (3+ calls to one guarded write), `TOOL_LOOP`, `TOOL_ERROR_RATE` (excluding `DENIED` guard blocks), and `LATENCY_SPIKE`.
- **Spend circuit breaker (`packages/db/src/guard.ts`):** Transitions `issue_refund` from `ALLOW` to `REQUIRE_APPROVAL` automatically once rolling 10-minute refunds hit `REFUND_BREAKER_INR` (default `50000`), opening a `SPEND_LIMIT` incident with zero LLM involvement.
- **Learned baselines (`apps/api/src/services/baselines.ts`):** Creates new versioned `BehaviouralBaseline` rows strictly from clean versions, refusing any version flagged as an incident suspect.

### Evidence-driven investigation
- **Automatic triage (`apps/api/src/services/investigator.ts`):** Starts automatically on new `MEDIUM`/`HIGH` incidents (`AUTO_INVESTIGATE=true`) with manual retry support and lazy recovery for stale interrupted runs.
- **Three parallel specialists (`apps/api/src/services/specialists.ts`):** Behaviour, Configuration (ordered LCS diff across prompts, models, params, and policies), and Impact (`computeBlastRadius`) run as isolated steps; one failure does not halt the others.
- **Evidence provenance (`packages/db/src/evidence.ts`):** Captures cited record hashes before a report is displayed and verifies later whether cited records are intact, changed, or missing.
- **Rules fallback:** If the investigator model errors or returns invalid JSON, RogueLens synthesizes a labeled `RULES_FALLBACK` (`PARTIAL` / `INCONCLUSIVE`) report from specialist evidence alone.

### Safe replay and experimentation
- **Zero-write replay boundary (`apps/mcp-server/src/tools/replay.ts`):** The `/replay` MCP endpoint registers only read-only tools answered strictly from frozen `CapturedDecisionContext` snapshots—never live databases or write tools.
- **Counterfactuals & single-factor experiments (`packages/replay/`):** Runs `K` trials per variant, marks mixed-model fallbacks or intra-variant flips as `INCONCLUSIVE`, and blocks experiments on factors that did not change.
- **Advisory fix checks (`packages/replay/src/remediation.ts`):** Tests a candidate version against past failed (regression) and past passing (held-out) snapshots; advisory only, never triggers approvals or mutations.

### Human-controlled incident response
- **Dual-lock quarantine (`apps/mcp-server/src/tools/control.ts`, `packages/db/src/containment.ts`):** Freezing `issue_refund` requires both a TrueForge runtime approval pause (`requireApprovalForTools`) and an unexpired, SHA-256-matched `APPROVED` `ApprovalRequest` in PostgreSQL.
- **Version-locked approvals:** Concurrent or stale decisions fail with `CONTROL_VERSION_CONFLICT` (`409`); expired requests transition to `EXPIRED` (`410`).
- **Fail-closed write guard (`apps/api/src/routes/internal.ts`, `apps/mcp-server/src/guard.ts`):** Every guarded write calls `POST /internal/guard/evaluate`. If the API or DB is unreachable or the control row is missing, writes are denied with `CONTROL_STATE_UNAVAILABLE`.
- **External agent HTTP API (`apps/api/src/routes/telemetry.ts`):** Any external script/agent can query `POST /api/v1/guard/check` and stream idempotent events to `POST /api/v1/telemetry/events` using a per-agent bearer key.

### Audit and accountability
- **Hash-chained audit log (`packages/db/src/audit.ts`):** Serializes appends per workspace with `pg_advisory_xact_lock` and stores chained SHA-256 hashes (`previousEventHash` -> `eventHash`).
- **Deterministic postmortem export (`apps/api/src/services/postmortem.ts`):** Generates markdown postmortems (timeline, financial impact, findings, evidence verification, follow-ups) purely from stored records without calling a model.

---

## Demo showcase

The primary reference demonstration runs against **synthetic data only** (`38` seeded support cases in `fixtures/`, INR amounts, and synthetic `returns-agent` / `chargeback-agent` history).

<img src="docs/assets/incident-lifecycle.svg" alt="One incident, five steps: detected, investigated, your approval, frozen, rolled back" width="100%" />

1. **Baseline (`v1`) & Regression (`v2`):** Under `v1`, `refund-agent` checks `check_refund_policy` before acting. Releasing `v2` adds one prompt instruction causing `GOLD`-tier customers to be refunded without checking policy (e.g., `case_019` and `case_023`).
2. **Detection & Investigation:** `POLICY_INELIGIBLE_REFUND` (`HIGH`) opens an incident and launches investigation automatically. Specialists gather behaviour rates, prompt diffs, and blast radius; the investigator pauses on `quarantine_tool`.
3. **Human Approval & Enforcement:** An operator reviews the evidence in `/app/incidents/[id]` and approves freezing `issue_refund`. Subsequent `issue_refund` calls fail at the tool boundary with `TOOL_BLOCKED`, while read tools (`get_order`, `get_customer_history`, `check_refund_policy`) continue working.
4. **Counterfactual Replay, Fix Check & Recovery:** Replaying a captured decision snapshot shows `v1` denying and `v2` approving under identical frozen read inputs (`SUPPORTED_DIFFERENCE`). An advisory fix check tests `v1` on regression and held-out cases before the operator approves rollback (`SWITCH_CONFIG_VERSION`) and unfreeze (`RESTORE_TOOL`).

```mermaid
sequenceDiagram
    autonumber
    participant Agent as Monitored Agent (v2)
    participant MCP as Business MCP (/mcp)
    participant Guard as Fastify Guard (/internal/guard/evaluate)
    participant Detector as Drift Detector & Investigator
    participant Human as Operator (/app)

    Agent->>MCP: issue_refund (skips policy check)
    MCP->>Guard: Check QuarantineState + spend breaker
    Guard-->>MCP: ALLOW (pre-freeze)
    Detector->>Detector: POLICY_INELIGIBLE_REFUND -> Open Incident + Run 3 Specialists
    Detector->>Human: Pause on quarantine_tool (PENDING ApprovalRequest)
    Human->>Guard: POST /api/approvals/:id/decision (APPROVE + controlVersion)
    Guard->>Guard: Atomic QuarantineState=BLOCK + hash-chained AuditEvent
    Agent->>MCP: Next issue_refund attempt
    MCP->>Guard: Check QuarantineState
    Guard-->>MCP: DENY (TOOL_BLOCKED) — read tools stay ALLOW
```

A secondary scripted demonstration (`pnpm sample-agent --fault`) exercises `procurement-agent` over the external HTTP guard and telemetry routes (`POST /api/v1/guard/check` and `POST /api/v1/telemetry/events`) without an LLM.

---

## Architecture

<img src="docs/assets/architecture.svg" alt="Architecture: web console and external agent call the Fastify API, which stores state in Neon Postgres and runs agents through TrueForge, the Groq relay and the MCP server" width="100%" />

```mermaid
flowchart LR
    Web["Next.js 16 Console (/app)<br/>Public /docs, /security, /status"] -->|"/api/* first-party proxy"| API["Fastify 5 Control Plane (:4000)<br/>Auth · Recorder · Drift · Replay · Guard"]
    Ext["Scripted External Agent<br/>(sample-agent.mjs)"] -->|"Bearer key (/api/v1/*)"| API
    ExtPlan["External Framework SDKs<br/>[PLANNED H2]"] -.-> API
    API <-->|"Prisma 7 + pg pool"| DB[("Neon PostgreSQL<br/>Authoritative Store + Audit Chain")]
    API -->|"packages/trueforge-adapter"| TF["TrueForge 0.188.0 (:8790)"]
    TF -->|"OpenAI-compat"| Relay["Groq Relay (:4300)<br/>Strips reasoning_content + 429 retry"]
    TF -->|"/mcp & /control & /evidence & /replay"| MCP["MCP Server (:4100)"]
    MCP -->|"POST /internal/guard/evaluate"| API
```

### Key Architectural Boundaries
- **Fastify owns deterministic state:** Policy eligibility, drift detection, spend breaker, approval validation, quarantine transitions, and audit hashing all execute in deterministic TypeScript/PostgreSQL code.
- **TrueForge is isolated behind an adapter:** `packages/trueforge-adapter` is the sole package importing `@truefoundry/trueforge-sdk`. TrueForge's local SQLite store (`.trueforge/`) is harness-internal only; Neon PostgreSQL is the product system of record.
- **Four isolated MCP endpoints (`apps/mcp-server` on `:4100`):**
  - `/mcp` (`roguelens-business`): 3 read tools + 2 guarded write tools (`issue_refund`, `escalate_case`), authenticated via `MCP_INTERNAL_TOKEN` and trusted `x-rogue-*-id` headers.
  - `/control` (`roguelens-control`): Exposes `quarantine_tool`, requiring both a paused TrueForge approval and an `APPROVED` DB request.
  - `/evidence` (`roguelens-evidence`): 5 read-only, 25-row-capped investigation tools (5 of 10 planned tools implemented).
  - `/replay` (`roguelens-replay`): Exposes the 3 read tools backed strictly by frozen decision snapshots, with zero write tools registered.
- **Groq relay (`scripts/groq-relay.mjs`):** Strips `reasoning_content` from assistant message history (preventing Groq 400 rejections on multi-step tool turns), retries 429 rate-limit responses, and optionally fails over to a configured OpenAI-compatible provider while reporting fallback usage via `GET /_relay/stats`.

---

## Technology stack

Verified from root and workspace manifests (`package.json`, `pnpm-lock.yaml`, `Dockerfile`, `render.yaml`):

| Layer | Technologies | Notes & Deployment Status |
|---|---|---|
| **Web Frontend** | Next.js `16.5.1`, React `19.3.1`, Tailwind CSS `4.3.3` (`@tailwindcss/turbopack`), `lucide-react` | Deployed on Vercel (`apps/web`, root `/`, `/login`, `/docs`, `/security`, `/status`, `/app/*`); proxies `/api/*` first-party. |
| **Backend API** | Fastify `^5.12.8`, TypeScript `^5`, `zod` `4.6.7`, `fastify-type-provider-zod` `^7.0.0`, `@fastify/cookie` | Runs on `:4000`; owns auth, flight recorder, drift signals, investigator orchestration, guard, approvals, postmortems. |
| **Database & ORM** | PostgreSQL (Neon), Prisma `7.10.1` (`@prisma/adapter-pg`, `pg` `^8.23.1`) | Pooled `DATABASE_URL` for runtime, direct `DIRECT_DATABASE_URL` for migrations, separate `TEST_DATABASE_URL` for tests. |
| **Agent Runtime** | `@truefoundry/trueforge-sdk` `0.188.0` + `scripts/start-trueforge.mjs` | Runs local TrueForge `:8790` with `OUTBOUND_URL_ALLOWED_HOSTS` scoped to loopback (`127.0.0.1`, `localhost`). |
| **Tool Boundary** | `@modelcontextprotocol/server` `2.5.0`, `@modelcontextprotocol/node` `2.1.2` | Stateless Streamable HTTP on `:4100`. |
| **Replay Engine** | `packages/replay` | Snapshot capture, counterfactual trials, single-factor experiments, advisory remediation checks. |
| **Models** | Groq free tier (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`) | Optional OpenAI-compatible fallback (`FALLBACK_*`; NVIDIA NIM endpoint by default in `.env.example`). |
| **Testing** | Vitest `^5.1.2` | Unit and integration suites covering packages, MCP boundaries, API routes, and lifecycle flows. Playwright browser E2E not yet added. |
| **Deployment Config** | Vercel (`apps/web`), Render Blueprint (`render.yaml`, `Dockerfile`), `scripts/backend.mjs` | Backend image runs two memory-capped Node processes (`NODE_OPTIONS=--max-old-space-size=160`) to fit a 512 MB Render container. Free-tier backend sleeps after 15 idle minutes. |

---

## Quick start

### Prerequisites
- **Node.js `>=22.14`** and **pnpm `12.26.0`** (`corepack enable && corepack prepare pnpm@12.26.0 --activate`).
- A **Neon PostgreSQL** project (free tier) with **two separate databases** (e.g., `rogue_agent` for dev and `rogue_agent_test` for tests). Docker is not required locally.
- A **Groq API key** (free tier from [console.groq.com/keys](https://console.groq.com/keys)).

### 1. Clone, install, and configure

```bash
git clone https://github.com/adarsh-67r/RogueLens.git
cd RogueLens
pnpm install
cp .env.example .env
```

Generate local secrets for `AUTH_COOKIE_SECRET` and `MCP_INTERNAL_TOKEN` (16+ chars):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Populate `.env` with your Neon `DATABASE_URL` (pooled), `DIRECT_DATABASE_URL` (direct), `TEST_DATABASE_URL` (separate test DB), `GROQ_API_KEY`, `DEMO_OPERATOR_PASSWORD`, `AUTH_COOKIE_SECRET`, and `MCP_INTERNAL_TOKEN`. Leave `TRUEFORGE_TOKEN` empty for local standalone TrueForge.

### 2. Migrate and seed synthetic data

```bash
pnpm db:migrate
pnpm db:seed
```

### 3. Start the local stack

```bash
pnpm demo
```

`pnpm demo` starts TrueForge (`:8790`), Groq relay (`:4300`), MCP server (`:4100`), Fastify API (`:4000`), and Next.js (`:3000`) in one terminal without file watching and restarts any service that exits. For watch mode during development, run four separate terminals:

```bash
pnpm trueforge   # 1. TrueForge (:8790) + Groq relay (:4300)
pnpm dev:mcp     # 2. MCP server (:4100)
pnpm dev:api     # 3. Fastify API (:4000)
pnpm dev         # 4. Next.js web app (:3000)
```

Open **`http://localhost:3000/app`**. Sign in with `operator@demo.roguelens.local` and your `DEMO_OPERATOR_PASSWORD` (or use the one-click **Use the demo account** button when `DEMO_MODE=true`).

### 4. Verification commands

> **Warning:** `pnpm test` resets and seeds `TEST_DATABASE_URL` before running DB and API integration suites. Always point `TEST_DATABASE_URL` at a dedicated test database—never your dev or production database.

```bash
pnpm typecheck   # TypeScript checks across packages/*, apps/api, apps/mcp-server
pnpm lint        # ESLint across apps/web
pnpm test        # Vitest suite (DB/API suites skip if TEST_DATABASE_URL is unset)
pnpm build       # Production Next.js build
```

Additional CLI workflows (with the local stack running):

```bash
pnpm --filter @rogue-agent/trueforge-adapter smoke
pnpm --filter @rogue-agent/api run:cases -- --version v2 --limit 10
pnpm sample-agent --fault
pnpm lifecycle   # Full automated API incident lifecycle check (requires DEMO_MODE=true)
```

---

## Configuration reference

All configuration lives in `.env` (gitignored; see [`.env.example`](.env.example) for defaults). Never commit `.env` or paste credentials into logs or issues.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Neon **pooled** Postgres URL (`-pooler`) used by runtime queries. |
| `DIRECT_DATABASE_URL` | Yes | Neon **direct** Postgres URL used by `prisma migrate`. |
| `TEST_DATABASE_URL` | For DB tests | Direct Postgres URL for a separate test DB reset by `pnpm test`. |
| `AUTH_COOKIE_SECRET` | Yes | Secret signing `HttpOnly` operator session cookies. |
| `DEMO_OPERATOR_EMAIL`, `DEMO_OPERATOR_PASSWORD` | Yes | Seeded demo operator credentials (`scrypt` hashed in DB). |
| `GROQ_API_KEY` | Yes | Groq API key for `GROQ_MODEL_ID` (`openai/gpt-oss-20b`) and `GROQ_INVESTIGATOR_MODEL_ID` (`openai/gpt-oss-120b`). |
| `FALLBACK_API_KEY`, `FALLBACK_MODEL`, `FALLBACK_BASE_URL` | Optional | Secondary OpenAI-compatible provider (NVIDIA NIM default) used if Groq hits its daily rate limit. |
| `MCP_INTERNAL_TOKEN` | Yes | Shared bearer secret (`>=16` chars) protecting internal MCP endpoints and `/internal/guard/evaluate`. |
| `REFUND_BREAKER_INR` | Optional | 10-minute rolling refund cap per agent before `issue_refund` requires approval (default `50000`). |
| `AUTO_INVESTIGATE` | Optional | Automatically launches investigations on open incidents (`false` disables). |
| `DEMO_MODE` | Optional | Enables `POST /api/demo/reset` and passwordless `/api/auth/demo` sign-in. Disable outside synthetic demos. |
| `TRUEFORGE_BASE_URL`, `TRUEFORGE_TOKEN` | Optional | Local TrueForge URL (`http://localhost:8790`); token stays empty locally. |
| `ROGUELENS_SKILL_REF` | Optional | Commit SHA for `skills/incident-triage/SKILL.md` (currently unsupported locally without Daytona sandbox). |

---

## System architecture & code map

```mermaid
flowchart TB
    subgraph WEB["apps/web · Next.js 16 (:3000 / Vercel)"]
        W_PUB["app/page.tsx · docs/ · security/ · status/ · login/"]
        W_APP["app/app/** · components/console/* · proxy.ts"]
        W_API["lib/api.ts (api, usePoll) · next.config.ts (/api/* rewrite)"]
        W_PUB --> W_API
        W_APP --> W_API
    end

    subgraph API["apps/api · Fastify 5 (:4000 / Render)"]
        A_SRV["src/server.ts (buildServer) · plugins/require-auth.ts"]
        A_ROUTES["routes/{auth,agents,console,actions,internal,telemetry,health}.ts"]
        A_EXEC["services/refund-runner.ts (startRefundExecution) · flight-recorder.ts"]
        A_DET["services/drift-detector.ts · baselines.ts · root-cause.ts · recovery.ts"]
        A_INV["services/specialists.ts · investigator.ts · postmortem.ts"]
        A_SRV --> A_ROUTES
        A_ROUTES --> A_EXEC
        A_ROUTES --> A_DET
        A_ROUTES --> A_INV
    end

    subgraph MCP["apps/mcp-server · Streamable HTTP (:4100)"]
        M_SRV["src/server.ts (createMcpHttpServer) · identity.ts (readIdentity)"]
        M_BUS["tools/business.ts (/mcp) + src/guard.ts (httpGuard)"]
        M_CTRL["tools/control.ts (/control: quarantine_tool)"]
        M_EV["tools/evidence.ts (/evidence: 5 read tools)"]
        M_REP["tools/replay.ts (/replay: snapshot-only)"]
        M_SRV --> M_BUS
        M_SRV --> M_CTRL
        M_SRV --> M_EV
        M_SRV --> M_REP
    end

    subgraph PACKAGES["packages/* · Shared Domain, Replay, Runtime & DB"]
        P_SHD["packages/shared: policy.ts · config-diff.ts · report.ts · redact.ts · errors.ts"]
        P_REP["packages/replay: snapshot.ts · runner.ts · experiments.ts · remediation.ts · classifier.ts"]
        P_TFA["packages/trueforge-adapter: client.ts · setup.ts · event-mapper.ts · relay.ts"]
        P_DB["packages/db: prisma/schema.prisma · client.ts (createPrisma) · guard.ts · containment.ts · blast-radius.ts · evidence.ts · audit.ts · seed.ts"]
    end

    subgraph RUNTIME["scripts/ · Agents, Relays & Deploy"]
        S_RUN["scripts/demo.mjs · scripts/backend.mjs (Dockerfile, render.yaml)"]
        S_TF["scripts/start-trueforge.mjs -> TrueForge 0.188.0 (:8790)"]
        S_REL["scripts/groq-relay.mjs (:4300: stripReasoning, /_relay/stats)"]
        S_EXT["scripts/sample-agent.mjs · scripts/lifecycle-check.mjs"]
        A_FIX["agents/refund-agent/{v1,v2}.json · fixtures/*.json · skills/incident-triage/SKILL.md"]
        S_TF --> S_REL
    end

    W_API -->|"HttpOnly cookie + JSON"| A_SRV
    S_EXT -->|"Bearer key (/api/v1/*)"| A_ROUTES
    A_EXEC --> P_TFA
    A_INV --> P_TFA
    A_INV --> P_REP
    P_TFA <-->|"HTTP + SSE"| S_TF
    S_TF -->|"/mcp, /control, /evidence, /replay"| M_SRV
    M_BUS -->|"POST /internal/guard/evaluate"| A_ROUTES
    M_REP --> P_REP
    API --> P_DB
    API --> P_SHD
    MCP --> P_DB
    MCP --> P_SHD
    A_EXEC -.->|"Loads prompts & cases"| A_FIX
```

| Workspace / Directory | Entrypoints & Key Modules | Responsibility |
|---|---|---|
| `apps/web` | `app/page.tsx`, `app/app/**`, `components/{landing,console,docs,site}`, `lib/api.ts`, `next.config.ts` | Landing page, public `/docs` `/security` `/status`, authenticated `/app/*` console, and first-party `/api/*` proxy |
| `apps/api` | `src/server.ts`, `routes/{auth,agents,console,actions,internal,telemetry,health}.ts`, `services/*` | Fastify API, cookie auth, flight recorder, 7 drift signals, specialists, investigator, postmortems, internal guard |
| `apps/mcp-server` | `src/server.ts`, `src/guard.ts`, `src/identity.ts`, `src/tools/{business,control,evidence,replay}.ts` | Stateless Streamable HTTP MCP endpoints (`/mcp`, `/control`, `/evidence`, `/replay`) with bearer + header auth |
| `packages/db` | `prisma/schema.prisma`, `src/{client,guard,containment,blast-radius,evidence,audit,read-tools,seed,reset,fleet}.ts` | Prisma 7 + Neon PostgreSQL store, hash-chained audit ledger, evidence provenance, blast radius, demo fixtures |
| `packages/replay` | `src/{snapshot,fixtures,runner,experiments,remediation,classifier}.ts` | 8-input decision snapshot capture, counterfactual `K`-trial runner, single-factor experiments, advisory fix checks |
| `packages/shared` | `src/{policy,config-diff,report,redact,errors,enums,auth,fixtures,tool-result}.ts` | Shared Zod v4 contracts, deterministic refund eligibility (`evaluateRefundPolicy`), LCS config diffs, redaction |
| `packages/trueforge-adapter` | `src/{client,setup,event-mapper,relay,types}.ts` | Sole importer of `@truefoundry/trueforge-sdk@0.188.0`, stream delta merging, `reasoningContent` stripping |
| `scripts/` & Deploy | `demo.mjs`, `backend.mjs`, `start-trueforge.mjs`, `groq-relay.mjs`, `sample-agent.mjs`, `Dockerfile`, `render.yaml` | Local supervisor, 512 MB Render two-process launcher, Groq relay with fallback, scripted external agent & lifecycle check |
| `agents/`, `fixtures/`, `skills/` | `agents/refund-agent/{v1,v2}.json`, `fixtures/*.json`, `skills/incident-triage/SKILL.md` | Compliant `v1` & regressed `v2` prompts, 38 synthetic cases, and unmounted triage skill (`SKILL.md` needs Daytona) |

---

## Documentation

| Document / Page | Purpose |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Engineering ground rules, verified TrueForge/Groq quirks, and architectural decision log |
| [`docs/architecture.md`](docs/architecture.md) | Technical architecture, component boundaries, invariants, and lifecycle diagrams |
| [`docs/plan.md`](docs/plan.md) | Three-horizon product & implementation roadmap and feature status matrix |
| [`docs/demo-script.md`](docs/demo-script.md) | Step-by-step live demo walkthrough and failure drills |
| [`docs/submission-facts.md`](docs/submission-facts.md) | Verified demo/system facts and explicit non-claims |
| [`docs/engineering-audit.md`](docs/engineering-audit.md) | Security/correctness audit findings, fixed bugs, and open items |
| [`docs/implementation-status.md`](docs/implementation-status.md) | Feature verification ledger across unit, integration, and runtime levels |
| [`docs/gap-report.md`](docs/gap-report.md) | Detailed breakdown of implemented vs. partial vs. unbuilt features |
| [Web Docs](https://roguelens.vercel.app/docs) · [Security](https://roguelens.vercel.app/security) · [Status](https://roguelens.vercel.app/status) | Public web documentation, trust model, and live browser health check |

---

## Security and limitations

RogueLens enforces hard deterministic boundaries around LLM outputs (see [Security](https://roguelens.vercel.app/security) and [`docs/engineering-audit.md`](docs/engineering-audit.md)):
- **Dual-lock human approvals:** Irreversible operations require both a TrueForge turn pause and an unexpired, SHA-256-bound, version-locked `ApprovalRequest` in PostgreSQL.
- **Fail-closed guard:** Guarded writes require `POST /internal/guard/evaluate`; unreachable API or missing control state denies writes (`CONTROL_STATE_UNAVAILABLE`).
- **Untrusted evidence:** Retrieved data is redacted before storage and wrapped inside escaped `<evidence>` blocks during investigation; report claims must cite records the model actually observed.
- **Hash-chained auditability:** Every control, release, approval, and guard denial is appended to a per-workspace hash chain.

**Known limitations (honestly documented, not production-hardened):**
- **Demo sign-in:** When `DEMO_MODE=true`, anyone can sign in as the seeded demo operator without a password (`POST /api/auth/demo`). Disable `DEMO_MODE` outside synthetic demonstrations.
- **Auth & headers:** `POST /api/auth/login` lacks rate limiting/lockout; hardened CSP/security headers are not yet configured.
- **Single tenant/role:** Workspace scoping exists in queries, but multi-tenant isolation and RBAC enforcement are not implemented.
- **Partial MCP evidence & Windows sandbox limits:** 5 of 10 planned `/evidence` MCP tools are built; `skills/incident-triage/SKILL.md` and sandboxed code execution do not run locally on Windows without Daytona.
- **In-process background work & test gaps:** Batches, replays, and investigations run in-process without a persistent job queue; Vitest covers API/DB/MCP logic, while Playwright browser E2E tests are not yet implemented.
- **Confidence & fallback caveats:** Model-reported confidence is uncalibrated (displayed as words, never probabilities), and fallback-model responses mark replays/fix checks `INCONCLUSIVE` when mixed or tested directly.

---

## Roadmap

See [`docs/plan.md`](docs/plan.md) for full milestones and acceptance criteria across all three horizons:

- **Horizon 1 (Current Focus):** Refund-agent & HTTP-sample reference slice — `[Implemented]` core flight recorder, 7 drift signals, spend breaker, 3 specialists + investigator, replay & advisory fix checks, dual-lock quarantine, hash-chained audit trail, postmortem export; `[Remaining]` 5 additional `/evidence` MCP tools, Playwright E2E suite, and login rate limiting.
- **Horizon 2 (Planned):** Framework-independent telemetry & SDKs (OpenTelemetry, LangGraph, CrewAI adapters), non-prompt root-cause classes (API/schema/stale data), multi-org tenant isolation, RBAC, and durable job queues.
- **Horizon 3 (Long-Term Vision):** Continuous behavioural monitoring across enterprise agent fleets with automated anomaly-to-containment verification and cross-incident learning.

---

## Contributing

1. Open an issue describing the bug, architectural proposal, or audit finding before large changes.
2. Run local verification checks before submitting a PR:
   ```bash
   pnpm typecheck
   pnpm lint
   pnpm test
   ```
3. **Strict repository rules (from [`AGENTS.md`](AGENTS.md)):**
   - **Synthetic or anonymized data only.** Never commit real customer data or logs.
   - **Never commit secrets.** Keep keys inside `.env` (gitignored); `.env.example` holds placeholders only.
   - **Commits use your own git identity** with no `Co-Authored-By` or AI attribution.
   - **Keep architecture docs in sync.** Schema changes require `pnpm --filter @rogue-agent/db migrate:dev` and matching updates to [`AGENTS.md`](AGENTS.md) / [`docs/architecture.md`](docs/architecture.md).

---

<div align="center">

Apache 2.0 License · Originated during Code Relay 5.0 (IIT Bhubaneswar, Agentic AI & Automation track)

<a href="https://github.com/adarsh-67r/RogueLens">GitHub</a> ·
<a href="https://roguelens.vercel.app">Website</a> ·
<a href="https://roguelens.vercel.app/docs">Docs</a> ·
<a href="https://roguelens.vercel.app/security">Security</a> ·
<a href="https://github.com/adarsh-67r/RogueLens/blob/main/LICENSE">License</a>

</div>
