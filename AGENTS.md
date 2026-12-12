# AGENTS.md

Guidance for AI coding agents and contributors working on RogueLens.
Claude Code loads this file through `CLAUDE.md`; put shared guidance here.

## Project

RogueLens is an incident response agent for **rogue AI agents**: AI agents running in production that
start making wrong decisions (for example, approving refunds they shouldn't).

When that happens, someone has to work out whether the cause was a changed prompt, a faulty tool, or a
bug, while the agent keeps acting. RogueLens does that investigation:

1. Reads the suspect agent's decision history.
2. Matches the bad decisions against recent prompt and tool changes.
3. Names the likely cause.
4. Freezes the suspect agent's permissions until a human approves a fix.
5. Produces a report a human can act on in under 2 minutes.

It has to be an agent rather than a fixed rule because telling a wrong decision from an
unusual-but-correct one depends on context across many past decisions.

Built for the Agentic AI & Automation track of Code Relay 5.0 (IIT Bhubaneswar).

## Design requirements

- A real job of **5+ steps across 2+ tools or data sources**.
- Plans, acts, and **recovers from at least one failure**.
- **Pauses for human approval before every irreversible action.** In RogueLens these are:
  - rolling back a prompt or tool change;
  - changing another agent's permissions (freeze and unfreeze).
- Ends with a short, actionable report.

## Platform: TrueForge

Built on [TrueForge](https://github.com/truefoundry/trueforge), TrueFoundry's MIT-licensed agent harness
([quickstart](https://trueforge.dev/quickstart)). The agent must use at least 4 of these capabilities,
and Tool Approval is mandatory:

| Capability | What it must cover in RogueLens |
|---|---|
| **Tool Approval (mandatory)** | Every irreversible action and the exact point where the agent pauses. |
| Sub-Agents | How the job is split, each sub-agent's role, and what it hands back. |
| Memory | What persists between runs and how it changes the next run. |
| Context Engineering | Handling large logs and tables (compaction, code mode, large tool results, deferred tools). |
| MCP Tools & Skills | Which MCP servers and `SKILL.md` skills are used, why, and what happens when one fails. |
| Sandboxed Code Execution | What code runs in the sandbox ([Daytona](https://daytona.io)) and how its result is checked before acting. |

Interface options: TrueForge chat UI, the TypeScript SDK (`@truefoundry/trueforge-sdk`), the embeddable
UI (`@truefoundry/trueforge-ui`), or the HTTP API.

## Rules

- **Synthetic or anonymized data only.** No real customer data or real company logs.
- **Never commit API keys or secrets.** Keep them in `.env` (gitignored). Prefer free tiers and
  open-source models.
- **AI tools never push.** Commit locally only when asked; the contributor reviews and pushes.
- **Commits use the contributor's own git identity, with no `Co-Authored-By` or other AI attribution**
  in commits or PR descriptions.
- Keep RogueLens an agent that investigates and acts. Don't let it turn into a generic chatbot or plain RAG.
- When a design decision changes (models, tools, capabilities, approval points, failure handling),
  record it here.

## Status

Early implementation. Read these before writing code:

- [`docs/architecture.md`](docs/architecture.md): the design contract (schemas, REST and MCP contracts,
  approval lifecycle, architectural invariants, failure matrix). Code must match it.
- [`docs/plan.md`](docs/plan.md): 11 phases with exit gates, scope tiers (build only Must-Have until it
  works end to end), target repo layout and `.env.example` contents.
- [`docs/submission.md`](docs/submission.md): Round 1 deck and Agent Card requirements.

**Planned stack (docs/plan.md §1):** pnpm workspace with `apps/web` (Next.js), `apps/api` (Fastify),
`apps/mcp-server` (MCP over Streamable HTTP), `packages/*` (Prisma 7 on Postgres, shared Zod schemas,
`trueforge-adapter`, `replay`), synthetic data in `fixtures/`, Vitest and Playwright for tests.
The TrueForge SDK is imported only inside `packages/trueforge-adapter`.

**Current code (Phases 1–9 thin vertical slice, verified live end to end on Neon + TrueForge + Groq):**
- `apps/web`: Next.js 16 App Router + Tailwind v4. Landing page (`app/page.tsx`, `components/landing/`),
  `/login`, and the operator console under `/app` (overview with demo runbook, agents, execution flight
  recorder, incidents with the investigation trace + approval panel, approvals, audit log, replays, settings), in
  `components/console/`. The browser reaches Fastify via a `next.config.ts` rewrite of `/api/*` (same-origin
  cookie). Dynamic pages are a server `page.tsx` wrapping a client view in `<Suspense>` that reads `useParams()`. Design tokens from architecture.md §2.4 are in
  `app/globals.css`. Next 16 differs from older versions; read `apps/web/node_modules/next/dist/docs/`
  before using unfamiliar APIs.
  **Console design system** (redesigned 2026-12-10; keep new screens consistent with it): minimal dark, every page answers
  "where are we, and what do I do?". Tokens are overridden under `.console` in `globals.css` (the landing page keeps its own).
  Primitives in `components/console/ui.tsx`: `PageHeader`, `Lead` (one status sentence, worked out from data the page already
  loads, with the next action), `Stats`/`Stat` (one band of figures), `Card` (rounded panel), `Tabs`, `ResponseTrack`
  (Detected, Investigated, Your approval, Frozen, Rolled back) and `MiniTrack`, `Status`/`Badge` (coloured icon plus words,
  never colour alone), `Button`/`buttonClass`/`ConfirmButton` (primary is white; destructive actions confirm inline, never
  `window.confirm`). Colour only carries meaning: red harm, blue needs you or running, amber waiting, green contained or
  healthy. Enum codes become words through `lib/labels.ts`. Icons are `lucide-react`; no component kit. Amounts use
  `money()`/`moneyWhole()` in `lib/api.ts` (rupees, every fixture order is INR). Below 768px the sidebar becomes a scrolling
  nav row in `shell.tsx`.
  **Frozen is contained (2026-12-12):** a frozen tool (BLOCK) is green with a lock (`FrozenBadge` / `Status`), never red; red
  stays for harm (refunds in error). The landing page uses the console's blue for "needs you" (`--color-accent` under `.landing`).
  `apps/web/proxy.ts` sends signed-out visitors on `/app/*` to `/login?next=` (checks the cookie exists; the API validates it).
  **Console look (2026-12-11):** the console has its own dot field and glass (the landing page is flat graphite): `Card`, `Stats` and the approval
  panel are frosted (`bg-surface/70 backdrop-blur-xl`, inset top highlight), buttons are pills (primary white with a soft glow),
  page `h1`s use the landing's white-to-grey heading while panel titles stay solid. The sidebar floats as a glass panel and
  collapses to an icon rail (remembered in `localStorage` key `rl-sidebar`). The mark is `Logo` in `ui.tsx` (same drawing as
  `app/icon.svg`): an R framed by three rounded corners, the red point standing where the fourth corner should be.
  `usePoll` keeps the last answer per path in memory, so reopening a page shows it at once and refreshes behind it.
  An approval past `expiresAt` is never shown as waiting (`isWaiting()` in `approval-panel.tsx`; `/api/overview` counts only unexpired ones).
- `apps/api`: Fastify 5 + `fastify-type-provider-zod`. `buildServer()` in `src/server.ts` emits the §8.1
  error envelope. Routes: `GET /api/health` and `/api/auth/{login,logout,me}` (scrypt passwords, HttpOnly
  cookie, only `sha256(token)` stored). `requireAuth` preHandler in `src/plugins/require-auth.ts`.
- `packages/shared` (`@rogue-agent/shared`): Zod enums, error codes, `redact()`, auth and fixture schemas,
  `evaluateRefundPolicy()` (the single source of refund eligibility), `ToolEvidenceResult`.
- `packages/db` (`@rogue-agent/db`): Prisma 7 schema (all §6.2 entities), committed migration,
  idempotent `seed()` and `resetDemo()`. The generated client in `src/generated` is gitignored and
  regenerated on install.
- `packages/trueforge-adapter` (`@rogue-agent/trueforge-adapter`): the only importer of the TrueForge SDK
  (pinned 0.188.0). `createTrueForgeAdapter()`, `mapEvent()` (unknown events → `RAW_UNKNOWN_<type>`),
  `configureGroqProvider()`, `registerRemoteMcpServer()`. What was verified live, and the SDK quirks, are in
  its `README.md`. `/api/health` reports TrueForge status.
- `apps/mcp-server`: Business MCP server (MCP SDK v2, stateless Streamable HTTP on :4100). Bearer
  `MCP_INTERNAL_TOKEN`; caller identity only from `x-rogue-*-id` headers; 5 tools in `src/tools/business.ts`;
  `/evidence` (`roguelens-evidence`, 5 read-only tools, 25 rows max). Guarded writes ask the API (`httpGuard` in `src/guard.ts` →
  `POST /internal/guard/evaluate`, same bearer token); any failure to reach it denies the write (`CONTROL_STATE_UNAVAILABLE`).
  The decision itself is `evaluateGuard()` in `packages/db/src/guard.ts`; `REQUIRE_APPROVAL` leaves a bound `RESTORE_TOOL` approval.
- `apps/api` refund runner (`src/services/refund-runner.ts`): runs the refund agent on a case through TrueForge
  under its active config version; routes `POST /api/agents/:agentId/active-config` and
  `POST /api/agents/:agentId/executions`. `scripts/run-cases.ts` runs N cases on v1 or v2 and scores them.
- Phase 4–9 services in `apps/api/src/services/`: `flight-recorder.ts` (redacted events, tool calls, Decision
  derived from what happened, BusinessOutcome vs ground truth), `drift-detector.ts` (deterministic signals →
  one incident per agent + suspect version), `specialists.ts` (behaviour / configuration / impact, read-only),
  `investigator.ts` (orchestrator: specialists → gpt-oss-120b TrueForge turn → pauses on `quarantine_tool`
  approval → resumes after the operator decides → Zod-validated report; falls back to a deterministic report
  if the model fails). In `packages/db`: hash-chained `appendAudit`, `computeBlastRadius`,
  `executeApprovedQuarantine`. Routes: `routes/console.ts` (reads), `routes/actions.ts` (batch runs,
  investigate, approval decision, propose rollback/unfreeze, demo reset).
- `apps/mcp-server` `/control` path (`roguelens-control`): `quarantine_tool`, which refuses unless an
  operator-APPROVED ApprovalRequest exists (the TrueForge pause and the stored approval are independent locks).
- `packages/replay` (`@rogue-agent/replay`, H1-M1): `captureDecisionContext()` freezes the 8 decision inputs when a run
  starts (all 3 read-tool answers, even ones the agent later skips); `createReplayCase()` + `runReplayTrials()` run K trials
  of baseline vs suspect version through TrueForge against the `/replay` MCP path (`roguelens-replay`), which answers only
  from the snapshot and registers no write tools; `classifyReplay()` gives SUPPORTED_DIFFERENCE / NO_DIFFERENCE /
  INCONCLUSIVE (incomplete snapshot or a flip within one version) / FAILED. Read-tool logic lives once in
  `packages/db/src/read-tools.ts` (live and snapshot share it). Routes: `POST /api/incidents/:id/replays`, `GET /api/replays/:id`.
  CLI: `pnpm --filter @rogue-agent/api run:replay -- --trials 3`.
- `scripts/start-trueforge.mjs` (`pnpm trueforge`): starts TrueForge 0.188.0 plus `scripts/groq-relay.mjs`.
- `fixtures/` (38 synthetic support cases with expected outcomes) and `agents/refund-agent/v1.json`/`v2.json`.
  The v2 flaw is one prompt line: GOLD customers are refunded without `check_refund_policy`.

Commands (repo root): `pnpm install`, `pnpm dev` (web, :3000), `pnpm dev:api` (:4000), `pnpm typecheck`,
`pnpm test` (Vitest; DB/API suites skip unless `TEST_DATABASE_URL` is set), `pnpm lint`,
`pnpm db:migrate` (applies migrations), `pnpm db:seed`, `pnpm db:reset` (requires `DEMO_MODE=true`).
Local stack: `pnpm trueforge` (TrueForge :8790 + Groq relay :4300, data in gitignored `.trueforge/`),
`pnpm dev:mcp` (:4100), `pnpm dev:api` (:4000). Checks: `pnpm --filter @rogue-agent/trueforge-adapter smoke`,
`pnpm --filter @rogue-agent/api run:cases -- --version v2 --limit 10`. To change the schema: edit `schema.prisma`, then `pnpm --filter @rogue-agent/db migrate:dev`.

**Decided:**
- **Database:** hosted Postgres on the Neon free tier, instead of Docker (not available on the dev
  machine). `DATABASE_URL` is pooled, `DIRECT_DATABASE_URL` is for migrations, and `TEST_DATABASE_URL`
  is a separate database that tests reset.
- **Model provider:** Groq free tier, chosen for cost (free) and speed. `openai/gpt-oss-20b` for the monitored
  refund agent (many runs, so rate limits matter) and `openai/gpt-oss-120b` for the RogueLens investigator.
  Groq retired Llama 3.x.
  Registered in TrueForge as a `custom` OpenAI-compatible provider named `groq`, so models are referenced as
  `groq/<id with dots turned into hyphens>`.
- **Sub-agents:** TrueForge 0.188.0 only has dynamic (model-spawned) sub-agents, so the 3 specialists run as
  separate TrueForge sessions driven by the investigation orchestrator (plan.md Phase 6 fallback).
- **Groq relay:** TrueForge replays model reasoning as `reasoning_content`, which Groq rejects (400 on every
  multi-step turn). `scripts/groq-relay.mjs` strips that field; TrueForge's Groq provider points at it.
- **Fallback model provider (2026-12-10):** if Groq's daily limit is hit, the relay sends chat requests to an optional
  OpenAI-compatible provider (`FALLBACK_API_KEY`, `FALLBACK_MODEL`, `FALLBACK_BASE_URL`; NVIDIA by default). It answers with a
  different model. Since 2026-12-11 the relay reports this (`GET /_relay/stats`): replay trials, fix checks, reports and runs
  record it. A replay is INCONCLUSIVE if it mixed models or tests the model; a fix check that used the fallback always is. See `docs/implementation-status.md`.
- **Investigator uses tools (2026-12-11):** it gets the 5 read-only `/evidence` tools beside `quarantine_tool` and is told to
  check the specialists' summary with 2 to 4 calls first. Each call is stored in `Investigation.toolTraceJson` and shown live
  on the incident page; refs a tool returned are citeable in the report.
- **Second agent, over an API (2026-12-11):** `procurement-agent` is a scripted sample (no model, `pnpm sample-agent [--fault]`)
  that RogueLens does not run. It asks `POST /api/v1/guard/check` before ordering and reports to `POST /api/v1/telemetry/events`,
  both authenticated by a per-agent key (derived from `MCP_INTERNAL_TOKEN` unless `TELEMETRY_AGENT_KEY` is set; only its hash
  is stored). Only the tool-call signals apply to it; its bad release repeats one order, which opens an incident that goes
  through the same investigator, approval and freeze. Replay and fix checks are hidden for it.
- **Root cause and recovery (2026-12-11):** the report's `rootCause` (category, status, what was ruled out) is set by fixed rules
  from the config diff, never by the model. After an approved rollback or unfreeze, the incident shows whether newer runs
  repeated the problem; it is read-only and closes nothing.
- **Automatic investigation (2026-12-11):** when the detector opens a new incident, `autoInvestigate()` starts the
  investigation (audit actor SYSTEM `drift-detector`), once per incident; the Investigate button stays for retries.
  The freeze still pauses for human approval. `AUTO_INVESTIGATE=false` turns it off.
- **Spend circuit breaker (2026-12-11):** a fixed rule in `evaluateGuard` (no model): once an agent's refunds in the last 10
  minutes reach `REFUND_BREAKER_INR` (default 50,000, above anything the demo issues), `issue_refund` moves ALLOW →
  REQUIRE_APPROVAL, an incident opens (`SPEND_LIMIT`) and is investigated, and the guard leaves a bound RESTORE_TOOL
  approval. It only tightens; BLOCK is decided first.
- **Postmortem export (2026-12-11):** `GET /api/incidents/:id/postmortem` returns markdown built by `buildPostmortem()`
  from stored records only (no model call); the incident page has Download and Copy buttons once a report exists.
- **`pnpm demo`** (`scripts/demo.mjs`) runs the four services without file watching and restarts any that exits (the MCP
  server once died mid-rehearsal with no stack trace).
- **Deployment (2026-12-12):** web on Vercel (root `apps/web`, `API_INTERNAL_URL` = the Render URL, so `/api/*` is proxied and
  the cookie stays first-party). Backend is one Docker image on Render (`Dockerfile`, `render.yaml`): TrueForge + relay, MCP and
  API talking over loopback; only the API (`HOST=0.0.0.0`, port 4000) is exposed. Database: Neon project `roguelens-prod`
  (us-east-1), separate from dev; migrations run at container start, `pnpm db:seed` is run once by hand against it.
  Set up by Pritesh. Live: web `roguelens.vercel.app`, API `roguelens-api.onrender.com` (Render free plan, Virginia).
  **Render free is 512 MB / 0.15 CPU:** under `scripts/demo.mjs` the launchers alone (pnpm, npx, tsx CLI) took ~460 MB and the
  instance sat at its memory limit, unresponsive. So the image runs `scripts/backend.mjs` instead: two processes (TrueForge,
  started directly via `TRUEFORGE_BIN`; and one process for relay + MCP + API), each heap capped by `NODE_OPTIONS`.
  **Sleep (2026-12-12):** every web page pings `GET /api/auth/demo` (no database) to start the wake-up early, `/login`
  shows a connecting state until it answers, and `.github/workflows/keep-awake.yml` pings every 10 minutes (remove after judging).
  `backend.mjs` starts the API first and TrueForge last, so sign-in works before TrueForge is up; runs and investigations
  started in that window fail or fall back to the rules report.
- **Docs page (2026-12-12):** `/docs` (public) documents how RogueLens works: `apps/web/app/docs/page.tsx` renders
  `components/docs/` (content in `content-*.tsx`, section list in `nav.ts` drives the sidebar and the ids). It wears the landing
  page's `.landing` scope; the landing navbar takes `home="/"` and `current="docs"` so its links work from `/docs`. When behaviour
  changes (signals, approvals, MCP tools, env vars), update the matching section; it is written from this file and the code.
- **Navbar pages (2026-12-12):** the landing navbar links to real pages, not landing anchors: Security, Status, Docs. `/status` polls
  the public `/api/health` every 5 s (`components/site/status-view.tsx`; an unreachable backend reads as asleep or restarting, not
  as an error); `/security` (`components/site/security-content.tsx`) states the trust model and its known gaps. Both use
  `InfoPage` (`components/site/info-page.tsx`). Phones get a "Menu" `<details>` instead of the centre links. Keep the Security
  page's "Known limits" true when auth, roles or headers change.
- **Demo account (2026-12-12):** while `DEMO_MODE=true`, `POST /api/auth/demo` signs a visitor in as the seeded demo
  operator without a password, and `/login` shows "Use the demo account" (`GET /api/auth/demo` says whether it is on).
  It exists so judges can open the deployed console; the password is never sent to the browser. Turn `DEMO_MODE` off for
  anything that is not synthetic.
- **TrueForge SSRF guard** blocks loopback MCP URLs; `pnpm trueforge` allowlists `127.0.0.1`/`localhost` only.
- **Tool approval (verified live):** `requireApprovalForTools` pauses the turn with `tool.approval_required`;
  approve/deny via `respondToToolApproval`. Denied tools never run. The monitored refund agent sets it to `[]`
  (runs unattended); RogueLens's own irreversible actions will use it.
- **Refund policy is not enforced by `issue_refund`** (architecture.md §7.4): policy-following is the agent's job,
  otherwise a rogue agent could do no harm and there'd be nothing to investigate.
- **Sandbox:** TrueForge's local sandbox doesn't run on Windows, so sandboxed code execution needs Daytona.

- **Groq free tier is 8,000 tokens/min**; one refund case uses most of it. The relay retries 429s after the
  delay Groq asks for, so cases run sequentially at ~10–45 s each.
- **Neon** drops idle connections; `createPrisma()` closes idle ones after 10 s and logs pool errors instead
  of crashing.
- **Approvals (Phase 9, thin):** freeze goes through the investigator's paused TrueForge turn; rollback
  (`SWITCH_CONFIG_VERSION`) and unfreeze (`RESTORE_TOOL`) are operator-proposed ApprovalRequests applied by the
  API after approval. Releasing v2 from the demo runbook still uses the direct `active-config` shortcut.
- **Release v2 is not an approval:** `POST /api/agents/:agentId/active-config` simulates the monitored team shipping a release; an
  `ApprovalRequest` needs an incident, and none exists yet. It writes a `CONFIG_RELEASED_DEMO` audit event. RogueLens's own
  irreversible actions (freeze, unfreeze, rollback) all pause for approval.
- **Not built yet:** 5 of the 10 planned `/evidence` tools (baseline, policy history, business outcomes, affected runs, config
  diff), Daytona sandbox, MCP Skills, Playwright e2e.

**RESUME FROM HERE (2026-12-09, late night): product polish before the 11 Dec 23:59 IST deadline.**
The plan is `~/.claude/plans/plan-the-next-thing-peppy-muffin-of-6557d708-f8aa-4738-a7ae-522f37915ca8.md`. Teammates own the deck and
the video; this work is only the product. Nothing below is committed; the contributor commits.
- **Done, steps 1 to 4:**
  - **Scoreboard.** `GET /api/incidents/:id` returns `outcome` (`incidentOutcome()` in `routes/console.ts`); `OutcomeFigures` in `incident.tsx` shows it.
  - **Approval alert.** A sticky strip and a `(n) Approval needed` tab title, in `shell.tsx`; `/api/overview` returns `nextApproval`.
  - **Live timers.** `useNow`/`span`/`timing` in `incident.tsx`, plus a duration on each specialist card.
  - **Agent fleet.** `packages/db/src/fleet.ts` `seedFleet()` is called from `seed()`. It adds the recorded synthetic agents `returns-agent` (healthy)
    and `chargeback-agent` (a RESOLVED incident with approvals, blast radius and a `HistoricalIncidentMemory` row).
    - `LIVE_AGENT_SLUGS` is exported from `@rogue-agent/db`.
    - `/api/overview` scopes controls, versions and the ledger to the live agent and returns `fleet` (shown by `FleetTable` in `fleet.tsx` on the
      overview and the agents page).
    - `/api/agents/:id` and `/api/incidents/:id` return `live`. A recorded agent's page says "Recorded history (synthetic), no live runs"; a
      recorded incident shows its recorded response in the trace and has no replay button or section.
    - Tests look agents up by slug; there is a fleet seed test.
- **Verified:**
  - 89/89 tests, typecheck and lint pass; the only 2 lint warnings were already there.
  - The fleet and recorded-incident pages were checked in the browser at desktop width.
  - The dev DB was reset; the live refund agent is on v1 with no runs.
- **Done, 2026-12-10:** `/api/overview` returns the open incident's `outcome` and the frozen status sentence names the blocked
  amount; per-page titles (template in `app/app/layout.tsx`); `Loading` is a skeleton; landing primary button goes to `/app`;
  web build and sloplint pass; `docs/demo-script.md` updated; dev DB reset.
- **Live rehearsal passed 2026-12-10**, including mobile width, tab titles, approval strip, timers and scoreboard. Read tools
  (`packages/db/src/read-tools.ts`) retry once, then return `DATA_UNAVAILABLE`; `pnpm test` 91/91.
- **Browser sign-in for checks:** `/login` needs `DEMO_OPERATOR_PASSWORD` from `.env`. Never print it.

**Earlier notes (as of 2026-12-09, evening):**
- H1-M2 done: guard behind the API with fail-closed MCP client, `WRITE_TOOL_ANOMALY` (3+ calls to one guarded write in one
  execution; HIGH for `issue_refund`), `/evidence` registry. `pnpm test` 87/87.
- Verified live through the HTTP guard (after `pnpm db:reset`): v2 refunded case_019/case_023 → incident → Investigate →
  approval after ~14 s → approved → `issue_refund` BLOCK ~6 s later → model report COMPLETE; then v2 cases got
  `TOOL_BLOCKED` while read tools still worked. First attempt fell back (`MODEL_FALLBACK`): gpt-oss-120b called a nonexistent
  `json` tool; the prompt now says the report is plain text. The impact finding now states amounts in INR.
- Prompt injection: `investigatorPrompt()` escapes `<` inside `<evidence>`, tested in `apps/api/test/investigator.test.ts`.
- `docs/demo-script.md`: pre-recording setup, a 2.5-minute recording plan, failure drills for the deck.
- H1-M1 replay backend done and verified live: after `pnpm db:reset`, v2 refunded case_019/case_023 (GOLD, ineligible) →
  incident → `run:replay` gave SUPPORTED_DIFFERENCE (v1 REFUND_DENIED ×3 with policy check, v2 REFUND_APPROVED ×3 without),
  same `inputSnapshotHash` on all 6 runs, refund count unchanged by replay. ~10–40 s per trial on Groq free tier.
- H1-M3 UI built: incident page has a "Counterfactual replay" list (the start button is in the page header, disabled while a
  replay runs); `/app/replays/[id]` compares baseline and suspect trials under a one-sentence result; `/app/settings` shows
  DB/TrueForge/MCP health, models, drift thresholds and the demo reset. `GET /api/settings` added. The console layout wraps
  `AppShell` in `<Suspense>` (it reads `usePathname()`; `pnpm build` failed without it).
- Console redesign done (2026-12-09, uncommitted): overview rewritten (status sentence, step rail, decision ledger, "Needs
  you" and "Agent setup" lists; `GET /api/overview` also returns the latest 80 `decisions` with `executionId` and `taskId`;
  `decision-mix.tsx` deleted); every other page got a `Lead` sentence and the quieter system above. Checked in the browser at
  desktop width: agents, agent, execution, incidents, incident (before investigating), replay, approvals, audit, settings.
  **Not yet seen live:** the mobile nav row, the incident page after Investigate (paused approval, frozen, rolled back), and
  the other overview states (run `Reset demo` and step through them).
  Each service needs its own terminal; `pnpm trueforge` never returns, so chaining them in one terminal starts only TrueForge.
- Checks (before H1-M2): `pnpm test` 71/71; `pnpm typecheck`, `pnpm --filter web build` and sloplint (0 FAIL) pass. The seed "reseeding"
  test has a 90 s timeout because a seed plus a reset over Neon took close to the 30 s limit.
- Dev DB: active version v2, one OPEN incident, `issue_refund` ALLOW, three replay cases, nothing investigated yet.
- Next: rehearse `docs/demo-script.md` in the browser, then the Round 1 deck and Agent Card
  (deadline 12 Dec 2026, 11:59 PM IST), then the demo video.
- Run order: `pnpm trueforge`, `pnpm dev:mcp`, `pnpm dev:api`, `pnpm dev`, then open http://localhost:3000/app.

**Decided 2026-12-10 (next engineering cycle, see `docs/gap-report.md`):**
- **Skill:** `skills/incident-triage/SKILL.md` (triage judgment), preloaded into the investigator. TrueForge 0.188.0 fetches
  skills only from a public git repo, so it is pinned by `ROGUELENS_SKILL_REF` (a commit SHA) and is off while that is unset.
  If registration or session creation fails, the investigation runs without it. **Verified 2026-12-10: it does not load.**
  TrueForge rejects `preload` for git skills and requires a sandbox provider for any skill (Daytona on Windows).
- **Report contract:** facts must cite evidence refs the model was shown (otherwise moved to `limitations`); `confidence`
  is optional, uncalibrated, and shown as words, never a percentage; `origin` (MODEL / RULES_FALLBACK) is set by RogueLens.
- **Evidence provenance:** `EvidenceRecord` is append-only; `captureEvidence` freezes every cited ref before a report is
  visible, hashing only non-lifecycle fields; `verifyEvidence` flags CHANGED / MISSING. Completeness means the recording is
  complete, not that the agent behaved well.
- **Replay experiments and fix checks (Phase 4):** single-factor experiments only for factors that changed; policy and context
  are not replayable (frozen in the snapshot). A fix check replays a candidate on past wrong (regression) and correct
  (held-out) snapshots; it is advisory and never approves, applies or blocks anything.
- **Monitoring (Phase 5):** each signal has its own severity; an incident opens only for MEDIUM+ (two different MEDIUMs make
  HIGH). Latency is LOW only (on Groq it measures rate limits). DENIED tool calls are the freeze working, never tool errors.
  Learned baselines are new rows and refuse an incident's suspect version.
