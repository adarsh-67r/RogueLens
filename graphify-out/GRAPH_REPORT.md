# Graph Report - RogueLens  (2026-12-10)

## Corpus Check
- 150 files · ~61,004 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 6 file(s) not represented in the graph (top: (none) 3, .example 1, .toml 1)

## Summary
- 950 nodes · 2022 edges · 58 communities (50 shown, 8 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 43 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a4fb2edc`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- ui.tsx
- Flight Recorder & Health
- mcp-server/src/server.ts
- Auth & Agent Routes
- Runners & Entrypoints
- Action Routes & Approvals
- enums.ts
- Investigator Orchestrator
- Web Package Config
- DB Package
- TS Configs
- Landing Page
- API Package
- Web TS Config
- TrueForge Capabilities
- Groq Relay
- Policy Enforcement Guard (POST /internal/guard/evaluate)
- Detection & Report Contracts
- Drift Detector
- Adapter Package
- Replay & Blast Radius Design
- Shared Package
- Workspace Build Config
- HANDOFF (2026-12-10, 09:10 IST)
- Runtime Services Overview
- Failure Matrix & Milestones
- Groq Decisions & Gotchas
- Root Layout
- Product Vision
- agent.tsx
- Architectural Invariants
- Neon & Setup
- App Icon
- Frontend Design Standard
- Status Matrix
- Round 1 Rubric
- Verified Compatibility
- Turn Streaming
- incident.tsx
- OverviewView
- mcp-server/package.json
- api/src/server.ts
- overview.tsx
- actions.ts
- replay/package.json
- replay.tsx
- settings.tsx
- shared/src/fixtures.ts
- specialists.ts
- approval-panel.tsx
- TrueForgeAdapter
- flight-recorder.ts
- fixtures.test.ts
- Demo script
- Horizon 1: complete the prototype
- redact
- Approval & Audit Manager

## God Nodes (most connected - your core abstractions)
1. `IncidentView()` - 33 edges
2. `Loading()` - 28 edges
3. `AppError` - 23 edges
4. `OverviewView()` - 22 edges
5. `usePoll()` - 20 edges
6. `appendAudit()` - 20 edges
7. `actionRoutes()` - 19 edges
8. `react` - 19 edges
9. `sha256Json()` - 19 edges
10. `TrueForgeAdapter` - 19 edges

## Surprising Connections (you probably didn't know these)
- `What connects to what` --references--> `executeApprovedQuarantine()`  [INFERRED]
  HANDOFF.md → packages/db/src/containment.ts
- `What connects to what` --references--> `resumeAfterDecision()`  [INFERRED]
  HANDOFF.md → apps/api/src/services/investigator.ts
- `TrueForge thin adapter boundary (TrueForgeAdapter interface)` --semantically_similar_to--> `trueforge-adapter package (only SDK importer)`  [INFERRED] [semantically similar]
  docs/architecture.md → AGENTS.md
- `Not built yet: replay, Daytona sandbox, MCP Skills, Playwright e2e` --semantically_similar_to--> `Explicitly deferred features (Daytona, MCP Skills, H2/H3)`  [INFERRED] [semantically similar]
  AGENTS.md → docs/plan.md
- `Execution capture and context engineering (pagination, compaction)` --semantically_similar_to--> `Flight recorder (flight-recorder.ts)`  [INFERRED] [semantically similar]
  docs/architecture.md → AGENTS.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Project doc set (AGENTS, architecture, plan, submission)** — agents, docs_architecture, docs_plan, docs_submission [EXTRACTED 1.00]
- **TrueForge capabilities RogueLens must use** — agents_tool_approval, agents_subagents_capability, agents_memory_capability, agents_context_engineering, agents_mcp_skills, agents_sandbox_daytona [EXTRACTED 1.00]
- **Detect, investigate, replay, approve, contain pipeline** — docs_architecture_detection_engine, docs_architecture_investigator_agent, docs_architecture_counterfactual_replay, docs_architecture_approval_lifecycle, docs_architecture_policy_guard [INFERRED 0.85]

## Communities (58 total, 8 thin omitted)

### Community 0 - "ui.tsx"
Cohesion: 0.11
Nodes (24): Page(), Page(), IncidentPage(), ConsoleLayout(), metadata, Data, ExecutionView(), ToolCall (+16 more)

### Community 1 - "Flight Recorder & Health"
Cohesion: 0.10
Nodes (24): BUSINESS_MCP_SERVER, registerBusinessMcp(), StartExecutionInput, out, tf, AdapterOptions, createSdkClient(), createTrueForgeAdapter() (+16 more)

### Community 2 - "mcp-server/src/server.ts"
Cohesion: 0.07
Nodes (43): GuardFn, httpGuard(), unavailable(), CallerIdentity, Headers, readIdentity(), bearerMatches(), createMcpHttpServer() (+35 more)

### Community 3 - "Auth & Agent Routes"
Cohesion: 0.11
Nodes (22): fastify, FastifyRequest, requireAuth(), SESSION_COOKIE, ensureRuntime(), AgentParams, agentRoutes(), loadAgent() (+14 more)

### Community 4 - "Runners & Entrypoints"
Cohesion: 0.05
Nodes (34): prisma, tf, { values }, prisma, { values }, port, url, devDependencies (+26 more)

### Community 5 - "Action Routes & Approvals"
Cohesion: 0.10
Nodes (34): AuditInput, Tx, prisma, createPrisma(), ContainmentResult, DecisionPlan, FLEET, FLEET_AGENT_SLUGS (+26 more)

### Community 6 - "enums.ts"
Cohesion: 0.11
Nodes (18): AccessClass, ActorType, AgentStatus, ApprovalActionType, ApprovalStatus, EventSource, ExecutionStatus, GuardDecision (+10 more)

### Community 7 - "Investigator Orchestrator"
Cohesion: 0.16
Nodes (21): consumeTurn(), CONTROL_MCP_SERVER, failedFinding(), fallbackReport(), Findings, finish(), finishWithFallback(), investigatorModel() (+13 more)

### Community 8 - "Web Package Config"
Cohesion: 0.08
Nodes (31): eslintConfig, dependencies, next@16.5.1, react@19.3.1, react-dom@19.3.1, devDependencies, eslint@^10, eslint-config-next@16.5.1 (+23 more)

### Community 9 - "DB Package"
Cohesion: 0.08
Nodes (27): dependencies, pg@^8.23.1, @prisma/adapter-pg@7.10.1, @prisma/client@7.10.1, @rogue-agent/shared@workspace:*, zod@4.6.7, devDependencies, prisma@7.10.1 (+19 more)

### Community 10 - "TS Configs"
Cohesion: 0.06
Nodes (24): extends, include, extends, include, extends, include, extends, include (+16 more)

### Community 11 - "Landing Page"
Cohesion: 0.13
Nodes (20): capabilities, gateFlow, GitHubMark(), Home(), LensMark(), DecisionField(), decisions, Rows() (+12 more)

### Community 12 - "API Package"
Cohesion: 0.10
Nodes (25): dependencies, fastify@^5.12.8, @fastify/cookie@^11.1.5, fastify-type-provider-zod@^7.0.0, @rogue-agent/db@workspace:*, @rogue-agent/replay@workspace:*, @rogue-agent/shared@workspace:*, @rogue-agent/trueforge-adapter@workspace:* (+17 more)

### Community 13 - "Web TS Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 14 - "TrueForge Capabilities"
Cohesion: 0.26
Nodes (11): Irreversible actions (rollback, freeze/unfreeze), MCP Tools & Skills capability, Memory capability, Not built yet: replay, Daytona sandbox, MCP Skills, Playwright e2e, Sandboxed Code Execution (Daytona), Sub-Agents capability, Tool Approval (mandatory TrueForge capability), TrueForge (agent harness) (+3 more)

### Community 15 - "Groq Relay"
Cohesion: 0.15
Nodes (9): fetchWithRetry(), HOP_HEADERS, retryDelayMs(), sleep(), startGroqRelay(), stripReasoning(), child, dataDir (+1 more)

### Community 16 - "Policy Enforcement Guard (POST /internal/guard/evaluate)"
Cohesion: 0.20
Nodes (8): Refund agent v1 (compliant) vs v2 (GOLD skips policy check), Agent roster and authority boundaries, Authoritative quarantine state and guard flow, High-level component architecture, Business MCP tools (get_order, get_customer_history, check_refund_policy, issue_refund, escalate_case), Policy Enforcement Guard (POST /internal/guard/evaluate), Monitored refund agent, Demo runbook (v1 cases, release v2, v2 cases, investigate)

### Community 17 - "Detection & Report Contracts"
Cohesion: 0.18
Nodes (11): Delegation and safety rules (bounded, resumable steps), Detection engine, Drift signals (REFUND_RATE_SPIKE, ESCALATION_RATE_DROP, POLICY_INELIGIBLE_REFUND, WRITE_TOOL_ANOMALY), Standard error envelope and stable error codes, Incident entity, InvestigationReport output contract, Main investigator agent (read-only, InvestigationReport), Evidence MCP tools (10 read-only) (+3 more)

### Community 18 - "Drift Detector"
Cohesion: 0.22
Nodes (9): evaluateSignals(), evaluateWriteAnomaly(), openIncidentKey(), runDriftDetection(), SEVERITY_RANK, Signal, Thresholds, WRITE_BURST_MIN (+1 more)

### Community 19 - "Adapter Package"
Cohesion: 0.18
Nodes (11): dependencies, @truefoundry/trueforge-sdk@0.188.0, exports, name, private, scripts, smoke, typecheck (+3 more)

### Community 20 - "Replay & Blast Radius Design"
Cohesion: 0.24
Nodes (10): Backend: eight deterministic domain services, Blast-radius engine and analysis, CapturedDecisionContext (8 mandatory inputs), ConfigVersion (immutable), Controlled counterfactual replay, Database design (PostgreSQL + Prisma 7 schema), HistoricalIncidentMemory, QuarantineState (ALLOW / REQUIRE_APPROVAL / BLOCK) (+2 more)

### Community 21 - "Shared Package"
Cohesion: 0.20
Nodes (10): dependencies, zod@4.6.7, exports, zod, name, private, scripts, typecheck (+2 more)

### Community 22 - "Workspace Build Config"
Cohesion: 0.18
Nodes (10): allowBuilds, esbuild, prisma, @prisma/engines, sharp, unrs-resolver, minimumReleaseAgeExclude, overrides (+2 more)

### Community 23 - "HANDOFF (2026-12-10, 09:10 IST)"
Cohesion: 0.11
Nodes (18): trueforge-adapter package (only SDK importer), apps/web AGENTS.md (Next.js agent rules), CLAUDE.md imports AGENTS.md, docs/architecture.md (design contract), TrueForge thin adapter boundary (TrueForgeAdapter interface), docs/plan.md (roadmap), docs/submission.md (Round 1 spec), Done (+10 more)

### Community 24 - "Runtime Services Overview"
Cohesion: 0.20
Nodes (8): Context Engineering capability, Drift detector (drift-detector.ts), Flight recorder (flight-recorder.ts), Investigator orchestrator (investigator.ts), Business + control MCP server (apps/mcp-server), quarantine_tool (/control MCP path), Specialists (behaviour/configuration/impact), Execution capture and context engineering (pagination, compaction)

### Community 25 - "Failure Matrix & Milestones"
Cohesion: 0.25
Nodes (8): Failure handling matrix, Prompt injection defense (untrusted_evidence delimiters), Replay result classes (SUPPORTED_DIFFERENCE, NO_DIFFERENCE, INCONCLUSIVE, FAILED), Security and safety controls, Milestone H1-M3: replay comparison and settings UI, Milestone H1-M4: failure drills, security validation, Playwright E2E, Failure drill slide (3 likely failures), Pitch deck requirements (max 10 slides)

### Community 26 - "Groq Decisions & Gotchas"
Cohesion: 0.33
Nodes (5): Groq 8,000 tokens/min free-tier limit, Groq relay (scripts/groq-relay.mjs), Groq registered as custom provider (dots in names rejected), Troubleshooting gotchas (ports, Groq 429, Neon sleep), Four-process run order (trueforge, mcp, api, web)

### Community 27 - "Root Layout"
Cohesion: 0.33
Nodes (3): geistSans, jetbrainsMono, metadata

### Community 28 - "Product Vision"
Cohesion: 0.40
Nodes (3): Rogue AI agent, RogueLens (incident response agent for rogue AI agents), Product vision and core loop

### Community 29 - "agent.tsx"
Cohesion: 0.17
Nodes (24): Page(), Page(), Page(), Page(), AgentsView(), AgentView(), Data, Exec (+16 more)

### Community 30 - "Architectural Invariants"
Cohesion: 0.40
Nodes (4): Decision flight recorder (product thesis), Architectural invariants (8), Required architecture-level verification tests, mapEvent strips reasoningContent

### Community 39 - "incident.tsx"
Cohesion: 0.10
Nodes (25): Data, Finding, IncidentView(), act(), investigate(), propose(), replay(), timing() (+17 more)

### Community 40 - "OverviewView"
Cohesion: 0.15
Nodes (16): OverviewPage(), LoginPage(), metadata, investigateButton(), LoginForm(), submit(), OverviewView(), act() (+8 more)

### Community 41 - "mcp-server/package.json"
Cohesion: 0.12
Nodes (20): dependencies, @modelcontextprotocol/node@2.1.2, @modelcontextprotocol/server@2.5.0, @rogue-agent/db@workspace:*, @rogue-agent/replay@workspace:*, @rogue-agent/shared@workspace:*, zod@4.6.7, @rogue-agent/db (+12 more)

### Community 42 - "api/src/server.ts"
Cohesion: 0.19
Nodes (12): healthRoutes(), bearerMatches(), internalRoutes(), App, buildServer(), fastify, FastifyInstance, trueforgeDown (+4 more)

### Community 43 - "overview.tsx"
Cohesion: 0.19
Nodes (15): brokePolicy(), DecisionLedger(), describe(), LedgerDecision, Version, WORDS, FleetAgent, FleetTable() (+7 more)

### Community 44 - "actions.ts"
Cohesion: 0.24
Nodes (13): actionRoutes(), applyDirect(), Id, Runtime, createApproval(), startInvestigation(), TrueForgeAdapter, appendAudit() (+5 more)

### Community 45 - "replay/package.json"
Cohesion: 0.15
Nodes (15): dependencies, @rogue-agent/db@workspace:*, @rogue-agent/shared@workspace:*, @rogue-agent/trueforge-adapter@workspace:*, exports, ./fixtures, @rogue-agent/db, @rogue-agent/shared (+7 more)

### Community 46 - "replay.tsx"
Cohesion: 0.24
Nodes (10): ReplayPage(), Data, ReplayView(), RESULT, Run, Side(), summarise(), VERB (+2 more)

### Community 47 - "settings.tsx"
Cohesion: 0.26
Nodes (11): metadata, SettingsPage(), Health, pct(), Row(), Settings, SettingsView(), Thresholds (+3 more)

### Community 48 - "shared/src/fixtures.ts"
Cohesion: 0.19
Nodes (11): CustomerTier, DecisionType, PolicyEligibility, CustomerFixture, ExpectedOutcomeFixture, HistoricalIncidentFixture, OrderFixture, RefundPolicyFixture (+3 more)

### Community 49 - "specialists.ts"
Cohesion: 0.23
Nodes (11): behaviourSpecialist(), stats(), configurationSpecialist(), impactSpecialist(), Incident, pct(), SpecialistResult, SPECIALISTS (+3 more)

### Community 50 - "approval-panel.tsx"
Cohesion: 0.24
Nodes (10): ACTION_TEXT, Approval, ApprovalPanel(), decide(), ApprovalRow(), APPROVE_LABEL, useCountdown(), label() (+2 more)

### Community 51 - "TrueForgeAdapter"
Cohesion: 0.29
Nodes (3): startRefundExecution(), runTrial(), TrueForgeAdapter

### Community 52 - "flight-recorder.ts"
Cohesion: 0.33
Nodes (6): createFlightRecorder(), GUARDED_WRITES, json(), parseArgs(), parseToolOutput(), RefundPolicyRules

### Community 53 - "fixtures.test.ts"
Cohesion: 0.22
Nodes (5): f, AgentManifest, FixtureFiles, evaluateRefundPolicy(), rules

### Community 54 - "Demo script"
Cohesion: 0.33
Nodes (5): Before recording (about 5 minutes, off camera), Demo script, Failure drills (for the deck's failure slide), If something goes wrong on camera, Recording (about 2.5 minutes)

### Community 55 - "Horizon 1: complete the prototype"
Cohesion: 0.50
Nodes (3): Horizon 1: complete the prototype, Horizon 2: capable investigation platform, Horizon 3: AI agent reliability platform (12-step loop)

### Community 56 - "redact"
Cohesion: 0.50
Nodes (3): PATTERNS, redact(), REDACTED

### Community 57 - "Approval & Audit Manager"
Cohesion: 0.67
Nodes (3): Approval & Audit Manager, ApprovalRequest (6-state lifecycle), AuditEvent (append-only, hash-chained)

## Knowledge Gaps
- **25 isolated node(s):** `Differences from architecture.md section 5.1`, `AuditEvent (append-only, hash-chained)`, `Standard error envelope and stable error codes`, `Incident entity`, `CLAUDE.md imports AGENTS.md` (+20 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 344 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `HANDOFF (2026-12-10, 09:10 IST)` connect `HANDOFF (2026-12-10, 09:10 IST)` to `Investigator Orchestrator`?**
  _High betweenness centrality (0.108) - this node is a cross-community bridge._
- **What connects `Differences from architecture.md section 5.1`, `AuditEvent (append-only, hash-chained)`, `Standard error envelope and stable error codes` to the rest of the system?**
  _25 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `ui.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10795454545454546 - nodes in this community are weakly interconnected._
- **Why does `What connects to what` connect `Investigator Orchestrator` to `actions.ts`, `HANDOFF (2026-12-10, 09:10 IST)`?**
  _High betweenness centrality (0.107) - this node is a cross-community bridge._
- **Should `Flight Recorder & Health` be split into smaller, more focused modules?**
  _Cohesion score 0.09634146341463415 - nodes in this community are weakly interconnected._
- **Should `mcp-server/src/server.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06716417910447761 - nodes in this community are weakly interconnected._
- **Should `Auth & Agent Routes` be split into smaller, more focused modules?**
  _Cohesion score 0.1092436974789916 - nodes in this community are weakly interconnected._