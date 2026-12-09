# Graph Report - RogueLens  (2026-12-09)

## Corpus Check
- Corpus is ~49,971 words - fits in a single context window. You may not need a graph.

## Summary
- 774 nodes · 1524 edges · 39 communities (31 shown, 8 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 36 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Console Pages
- Flight Recorder & Health
- MCP Server Package
- Auth & Agent Routes
- Runners & Entrypoints
- Action Routes & Approvals
- Enums & Fixtures Tests
- Investigator Orchestrator
- Web Package Config
- DB Package
- TS Configs
- Landing Page
- API Package
- Web TS Config
- TrueForge Capabilities
- Groq Relay
- Approval & Audit Design
- Detection & Report Contracts
- Drift Detector
- Adapter Package
- Replay & Blast Radius Design
- Shared Package
- Workspace Build Config
- Agent Docs & Rules
- Runtime Services Overview
- Failure Matrix & Milestones
- Groq Decisions & Gotchas
- Root Layout
- Product Vision
- Refund Agent v1 vs v2
- Architectural Invariants
- Neon & Setup
- App Icon
- Frontend Design Standard
- Status Matrix
- Round 1 Rubric
- Verified Compatibility
- Turn Streaming

## God Nodes (most connected - your core abstractions)
1. `IncidentView()` - 23 edges
2. `OverviewView()` - 20 edges
3. `Loading()` - 20 edges
4. `AppError` - 19 edges
5. `actionRoutes()` - 17 edges
6. `createTrueForgeAdapter()` - 17 edges
7. `Status()` - 16 edges
8. `usePoll()` - 16 edges
9. `compilerOptions` - 16 edges
10. `TrueForgeAdapter` - 16 edges

## Surprising Connections (you probably didn't know these)
- `Product vision and core loop` --semantically_similar_to--> `RogueLens (incident response agent for rogue AI agents)`  [INFERRED] [semantically similar]
  docs/plan.md → AGENTS.md
- `Execution capture and context engineering (pagination, compaction)` --semantically_similar_to--> `Flight recorder (flight-recorder.ts)`  [INFERRED] [semantically similar]
  docs/architecture.md → AGENTS.md
- `TrueForge thin adapter boundary (TrueForgeAdapter interface)` --semantically_similar_to--> `trueforge-adapter package (only SDK importer)`  [INFERRED] [semantically similar]
  docs/architecture.md → AGENTS.md
- `Not built yet: replay, Daytona sandbox, MCP Skills, Playwright e2e` --semantically_similar_to--> `Explicitly deferred features (Daytona, MCP Skills, H2/H3)`  [INFERRED] [semantically similar]
  AGENTS.md → docs/plan.md
- `Pitch deck requirements (max 10 slides)` --references--> `TrueForge (agent harness)`  [EXTRACTED]
  docs/submission.md → AGENTS.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **TrueForge capabilities RogueLens must use** — agents_tool_approval, agents_subagents_capability, agents_memory_capability, agents_context_engineering, agents_mcp_skills, agents_sandbox_daytona [EXTRACTED 1.00]
- **Detect, investigate, replay, approve, contain pipeline** — docs_architecture_detection_engine, docs_architecture_investigator_agent, docs_architecture_counterfactual_replay, docs_architecture_approval_lifecycle, docs_architecture_policy_guard [INFERRED 0.85]
- **Project doc set (AGENTS, architecture, plan, submission)** — agents, docs_architecture, docs_plan, docs_submission [EXTRACTED 1.00]

## Communities (39 total, 8 thin omitted)

### Community 0 - "Console Pages"
Cohesion: 0.05
Nodes (86): Page(), Page(), Page(), Page(), Page(), IncidentPage(), Page(), ConsoleLayout() (+78 more)

### Community 1 - "Flight Recorder & Health"
Cohesion: 0.07
Nodes (33): ensureRuntime(), healthRoutes(), createFlightRecorder(), GUARDED_WRITES, json(), parseArgs(), parseToolOutput(), registerInvestigatorRuntime() (+25 more)

### Community 2 - "MCP Server Package"
Cohesion: 0.07
Nodes (38): dependencies, @modelcontextprotocol/node@2.1.2, @modelcontextprotocol/server@2.5.0, @rogue-agent/db@workspace:*, @rogue-agent/shared@workspace:*, zod@4.6.7, @rogue-agent/db, @rogue-agent/shared (+30 more)

### Community 3 - "Auth & Agent Routes"
Cohesion: 0.08
Nodes (31): fastify, FastifyRequest, requireAuth(), SESSION_COOKIE, AgentParams, agentRoutes(), loadAgent(), authRoutes() (+23 more)

### Community 4 - "Runners & Entrypoints"
Cohesion: 0.05
Nodes (34): prisma, tf, { values }, port, url, devDependencies, dotenv@^17, tsx@^4.23.15 (+26 more)

### Community 5 - "Action Routes & Approvals"
Cohesion: 0.13
Nodes (29): actionRoutes(), applyDirect(), Id, Runtime, startInvestigation(), appendAudit(), AuditInput, Tx (+21 more)

### Community 6 - "Enums & Fixtures Tests"
Cohesion: 0.06
Nodes (33): f, AccessClass, ActorType, AgentStatus, ApprovalActionType, ApprovalStatus, CustomerTier, DecisionType (+25 more)

### Community 7 - "Investigator Orchestrator"
Cohesion: 0.11
Nodes (31): consumeTurn(), CONTROL_MCP_SERVER, createApproval(), failedFinding(), fallbackReport(), Findings, finish(), finishWithFallback() (+23 more)

### Community 8 - "Web Package Config"
Cohesion: 0.08
Nodes (31): eslintConfig, dependencies, next@16.5.1, react@19.3.1, react-dom@19.3.1, devDependencies, eslint@^10, eslint-config-next@16.5.1 (+23 more)

### Community 9 - "DB Package"
Cohesion: 0.08
Nodes (27): dependencies, pg@^8.23.1, @prisma/adapter-pg@7.10.1, @prisma/client@7.10.1, @rogue-agent/shared@workspace:*, zod@4.6.7, devDependencies, prisma@7.10.1 (+19 more)

### Community 10 - "TS Configs"
Cohesion: 0.07
Nodes (22): extends, include, extends, include, extends, include, extends, include (+14 more)

### Community 11 - "Landing Page"
Cohesion: 0.13
Nodes (20): capabilities, gateFlow, GitHubMark(), Home(), LensMark(), DecisionField(), decisions, Rows() (+12 more)

### Community 12 - "API Package"
Cohesion: 0.11
Nodes (22): dependencies, fastify@^5.12.8, @fastify/cookie@^11.1.5, fastify-type-provider-zod@^7.0.0, @rogue-agent/db@workspace:*, @rogue-agent/shared@workspace:*, @rogue-agent/trueforge-adapter@workspace:*, zod@4.6.7 (+14 more)

### Community 13 - "Web TS Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 14 - "TrueForge Capabilities"
Cohesion: 0.20
Nodes (13): Irreversible actions (rollback, freeze/unfreeze), Memory capability, Not built yet: replay, Daytona sandbox, MCP Skills, Playwright e2e, Sandboxed Code Execution (Daytona), Sub-Agents capability, Tool Approval (mandatory TrueForge capability), TrueForge (agent harness), trueforge-adapter package (only SDK importer) (+5 more)

### Community 15 - "Groq Relay"
Cohesion: 0.20
Nodes (9): fetchWithRetry(), HOP_HEADERS, retryDelayMs(), sleep(), startGroqRelay(), stripReasoning(), child, dataDir (+1 more)

### Community 16 - "Approval & Audit Design"
Cohesion: 0.18
Nodes (13): Agent roster and authority boundaries, Human approval lifecycle (hash + version binding), Approval & Audit Manager, ApprovalRequest (6-state lifecycle), AuditEvent (append-only, hash-chained), Backend: eight deterministic domain services, High-level component architecture, Business MCP tools (get_order, get_customer_history, check_refund_policy, issue_refund, escalate_case) (+5 more)

### Community 17 - "Detection & Report Contracts"
Cohesion: 0.17
Nodes (12): MCP Tools & Skills capability, Delegation and safety rules (bounded, resumable steps), Detection engine, Drift signals (REFUND_RATE_SPIKE, ESCALATION_RATE_DROP, POLICY_INELIGIBLE_REFUND, WRITE_TOOL_ANOMALY), Standard error envelope and stable error codes, Incident entity, InvestigationReport output contract, Main investigator agent (read-only, InvestigationReport) (+4 more)

### Community 18 - "Drift Detector"
Cohesion: 0.21
Nodes (7): evaluateSignals(), openIncidentKey(), runDriftDetection(), SEVERITY_RANK, Signal, Thresholds, baseline

### Community 19 - "Adapter Package"
Cohesion: 0.18
Nodes (11): dependencies, @truefoundry/trueforge-sdk@0.188.0, exports, name, private, scripts, smoke, typecheck (+3 more)

### Community 20 - "Replay & Blast Radius Design"
Cohesion: 0.22
Nodes (9): Blast-radius engine and analysis, CapturedDecisionContext (8 mandatory inputs), ConfigVersion (immutable), Controlled counterfactual replay, Database design (PostgreSQL + Prisma 7 schema), Horizon 1: complete the prototype, Horizon 2: capable investigation platform, Horizon 3: AI agent reliability platform (12-step loop) (+1 more)

### Community 21 - "Shared Package"
Cohesion: 0.20
Nodes (10): dependencies, zod@4.6.7, exports, zod, name, private, scripts, typecheck (+2 more)

### Community 22 - "Workspace Build Config"
Cohesion: 0.18
Nodes (10): allowBuilds, esbuild, prisma, @prisma/engines, sharp, unrs-resolver, minimumReleaseAgeExclude, overrides (+2 more)

### Community 23 - "Agent Docs & Rules"
Cohesion: 0.33
Nodes (6): apps/web AGENTS.md (Next.js agent rules), CLAUDE.md imports AGENTS.md, docs/architecture.md (design contract), docs/plan.md (roadmap), docs/submission.md (Round 1 spec), trueforge-adapter README

### Community 24 - "Runtime Services Overview"
Cohesion: 0.20
Nodes (8): Context Engineering capability, Drift detector (drift-detector.ts), Flight recorder (flight-recorder.ts), Investigator orchestrator (investigator.ts), Business + control MCP server (apps/mcp-server), quarantine_tool (/control MCP path), Specialists (behaviour/configuration/impact), Execution capture and context engineering (pagination, compaction)

### Community 25 - "Failure Matrix & Milestones"
Cohesion: 0.29
Nodes (7): Failure handling matrix, Prompt injection defense (untrusted_evidence delimiters), Replay result classes (SUPPORTED_DIFFERENCE, NO_DIFFERENCE, INCONCLUSIVE, FAILED), Milestone H1-M3: replay comparison and settings UI, Milestone H1-M4: failure drills, security validation, Playwright E2E, Failure drill slide (3 likely failures), Pitch deck requirements (max 10 slides)

### Community 26 - "Groq Decisions & Gotchas"
Cohesion: 0.33
Nodes (5): Groq 8,000 tokens/min free-tier limit, Groq relay (scripts/groq-relay.mjs), Groq registered as custom provider (dots in names rejected), Troubleshooting gotchas (ports, Groq 429, Neon sleep), Four-process run order (trueforge, mcp, api, web)

### Community 27 - "Root Layout"
Cohesion: 0.33
Nodes (3): geistSans, jetbrainsMono, metadata

### Community 28 - "Product Vision"
Cohesion: 0.40
Nodes (3): Rogue AI agent, RogueLens (incident response agent for rogue AI agents), Product vision and core loop

### Community 29 - "Refund Agent v1 vs v2"
Cohesion: 0.40
Nodes (3): Refund agent v1 (compliant) vs v2 (GOLD skips policy check), Authoritative quarantine state and guard flow, Demo runbook (v1 cases, release v2, v2 cases, investigate)

### Community 30 - "Architectural Invariants"
Cohesion: 0.40
Nodes (4): Decision flight recorder (product thesis), Architectural invariants (8), Required architecture-level verification tests, mapEvent strips reasoningContent

## Knowledge Gaps
- **25 isolated node(s):** `Rogue AI agent`, `Business + control MCP server (apps/mcp-server)`, `Planned stack (pnpm workspace: web, api, mcp-server, packages)`, `CLAUDE.md imports AGENTS.md`, `Setup steps (install, .env, migrate, seed)` (+20 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 282 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `Runners & Entrypoints` to `Flight Recorder & Health`, `MCP Server Package`, `Auth & Agent Routes`, `Action Routes & Approvals`, `Enums & Fixtures Tests`, `Investigator Orchestrator`, `Drift Detector`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `actionRoutes()` (e.g. with `requireAuth()` and `buildServer()`) actually correct?**
  _`actionRoutes()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Rogue AI agent`, `Business + control MCP server (apps/mcp-server)`, `Planned stack (pnpm workspace: web, api, mcp-server, packages)` to the rest of the system?**
  _25 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Console Pages` be split into smaller, more focused modules?**
  _Cohesion score 0.05325537294563843 - nodes in this community are weakly interconnected._
- **Why does `@prisma/adapter-pg` connect `DB Package` to `Action Routes & Approvals`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `Flight Recorder & Health` be split into smaller, more focused modules?**
  _Cohesion score 0.0726764500349406 - nodes in this community are weakly interconnected._
- **Why does `dotenv` connect `Runners & Entrypoints` to `DB Package`, `Action Routes & Approvals`, `Flight Recorder & Health`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._