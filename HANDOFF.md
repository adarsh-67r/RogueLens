# HANDOFF (2026-12-11)

Read this, then `CLAUDE.md` (it loads `AGENTS.md`: rules, decisions, design system).

**Deadline:** submission closes **12 Dec 2026, 23:59 IST**. Teammates own the deck, Agent Card and video; give them
`docs/submission-facts.md` (verified facts, rehearsal numbers, what not to claim).

## Current state (2026-12-11)

- **Root cause is named** by fixed rules (`root-cause.ts`) and **"Did the fix work?"** watches runs after a rollback or
  unfreeze (`recovery.ts`, 3 clean runs = recovered).
- **Groq limits are per account, not per key:** a new key from the same account has the same 200,000 tokens/day per model.
  It refills slowly (about 8,000 an hour for `gpt-oss-20b`).
- **Don't run `pnpm test` while someone else is:** a shared `TEST_DATABASE_URL` gets wiped mid-run (foreign key errors).

- **Investigator looks up evidence itself**; each lookup shows on the incident page Timeline tab.
- **Second agent:** with the stack up, `pnpm sample-agent --fault` plays a scripted stock-reorder agent (no model) that
  repeats a purchase order. RogueLens opens an incident and asks to freeze `create_purchase_order`; approve, run it again and
  the order is REFUSED. Passed live 2026-12-11 (3 lookups, model report via the fallback model). In the video call it a
  scripted sample agent. After a demo reset it is clean again.
- **Uncommitted:** fallback-model attribution (`implementation 2.md` §B1), two MCP identity fixes, `pnpm lifecycle` (full incident
  check against `pnpm demo`; it resets demo data). **Record the video only with Groq quota available**: on the fallback
  model the replay can show no difference. After changing the Groq key, restart and click Run cases once. Status: `docs/implementation-status.md`.
- **Run it:** `pnpm demo` starts all four services in one terminal and restarts any that crash. It runs API and MCP
  **without file watching**: restart it after changing code.
- **Full live rehearsal passed twice** (2026-12-10 mostly on the NVIDIA fallback, 2026-12-11 on Groq): bad v2 refunds,
  incident, model report, evidence 8/8, replay SUPPORTED_DIFFERENCE, blocked refunds while frozen, fix check PASSED,
  rollback, unfreeze, audit chain intact. Script: `docs/demo-script.md`.
- **New today:** the investigation starts automatically when an incident opens (verified live: approval request 22 s
  after the bad refund, no clicks). Landing page replay copy corrected to real demo data.
- **Also new today:** spend circuit breaker (`REFUND_BREAKER_INR`, verified live with a ₹3,000 limit) and the postmortem
  download on the incident page (verified live). Repo cleanup: `graphify-out/` and `skills-lock.json` untracked, unused
  `button-link.tsx` removed, README has a repo layout.
- Checks: `pnpm test` 143/143 plus 1 new postmortem test, typecheck clean, lint 0 errors, web build passes.
- Dev DB was reset after the last check (v1, no runs).
- Open: the triage skill doesn't load (TrueForge needs a sandbox); MCP server crash not root-caused (restart covers it).

## Older notes (2026-12-10)

Read this, then `CLAUDE.md` (it loads `AGENTS.md`: rules, decisions, design system). For symbol-level questions use
graphify (`graphify query "..."`; code graph rebuilt 2026-12-10 09:10, refresh with `graphify update .`).
`graphify-out/` is local only (gitignored since 2026-12-11). Don't re-read the whole repo.

**Deadline:** product ready by **11 Dec 2026, 23:59 IST** (submission closes 12 Dec 23:59 IST).
Teammates own the deck and video. This work is only the product.

## What RogueLens is
An incident-response agent for rogue AI agents. A refund agent (v2 has a flaw: refunds GOLD customers without
`check_refund_policy`) makes bad refunds → drift detector opens an incident → RogueLens investigates with 3 specialists
→ pauses for human approval → freezes `issue_refund` → writes a report. Rollback and unfreeze also need approval.

## Repo state
- Branch `main`, last commit `a4fb2ed`. **A lot is uncommitted** (28 modified, 7 new files). The user commits; never push.
- New, untracked: `apps/api/src/routes/internal.ts`, `apps/api/test/guard-route.test.ts`,
  `apps/mcp-server/src/tools/evidence.ts`, `apps/web/components/console/fleet.tsx`, `docs/demo-script.md`,
  `packages/db/src/fleet.ts`, `packages/db/src/guard.ts` (plus this file).
- Checked today: `pnpm typecheck` clean, `pnpm test` **89/89** (~3 min, Neon), `pnpm lint` 0 errors, 2 warnings
  (`window.location.assign` in `shell.tsx:48` and `lib/api.ts:23`, old).
- `pnpm --filter web build` **not run** since the latest changes.
- No services were running when this was written.

## File structure
```
apps/web            Next.js 16 + Tailwind v4, :3000
  app/(public)/page.tsx      landing (components/landing/)
  app/login/                 login
  app/app/**/page.tsx        console routes (thin wrappers)
  components/console/        overview, fleet, agent, execution, incident, approval-panel,
                             lists (incidents/approvals/audit), replay, settings,
                             decision-ledger, shell (nav + approval strip), ui (primitives)
  lib/api.ts                 fetch client, usePoll, money(), fmtAgo(), duration helpers
apps/api            Fastify 5, :4000
  src/server.ts              buildServer(), registers routes
  src/routes/                auth, health, agents (release version, run case),
                             actions (batch, investigate, replay, approvals, demo reset),
                             console (all reads), internal (guard endpoint)
  src/services/              refund-runner, flight-recorder, drift-detector, investigator, specialists
  scripts/                   run-cases.ts, run-replay.ts
apps/mcp-server     MCP over Streamable HTTP, :4100
  src/server.ts              paths /mcp /control /evidence /replay
  src/guard.ts               httpGuard (fail closed)
  src/tools/                 business, control, evidence, replay, read-specs
packages/db         Prisma 7 (schema in prisma/schema.prisma): seed, fleet, reset, guard, containment,
                    blast-radius, audit (hash chain), read-tools, password, hash
packages/shared     Zod schemas, enums, errors, redact(), evaluateRefundPolicy()
packages/replay     snapshot, runner, classifier (counterfactual replay)
packages/trueforge-adapter   only importer of the TrueForge SDK (see its README.md)
agents/refund-agent v1.json, v2.json
fixtures/           synthetic data
scripts/            start-trueforge.mjs, groq-relay.mjs
docs/               architecture.md (design contract), plan.md, submission.md, demo-script.md
```

## What connects to what
```
browser :3000 --next.config rewrite /api/*--> API :4000 --Prisma--> Neon Postgres
API --trueforge-adapter--> TrueForge :8790 --> Groq relay :4300 --> Groq
TrueForge --MCP + x-rogue-*-id headers, bearer MCP_INTERNAL_TOKEN--> MCP server :4100
   /mcp      roguelens-business  (refund agent tools; writes are guarded)
   /control  roguelens-control   (quarantine_tool; needs an APPROVED ApprovalRequest)
   /evidence roguelens-evidence  (5 read-only tools)
   /replay   roguelens-replay    (answers from snapshot, no writes)
MCP guarded write --POST /internal/guard/evaluate--> API --> evaluateGuard() (packages/db/src/guard.ts)
```
Flow by file:
1. Run a case: `routes/agents.ts` or `routes/actions.ts` (batch) → `services/refund-runner.ts`
   (captures replay snapshot) → `flight-recorder.ts` → `drift-detector.ts` (opens incident).
2. Investigate: `routes/actions.ts` → `services/investigator.ts` → `specialists.ts` → TrueForge turn pauses on
   `quarantine_tool` → operator decides (`POST /api/approvals/:id/decision`) → `resumeAfterDecision` →
   `executeApprovedQuarantine` (`packages/db/src/containment.ts`) → report.
3. UI reads: `routes/console.ts` → `/api/overview` (with `fleet`, `nextApproval`), `/api/incidents/:id`
   (with `outcome`, `live`), `/api/agents/:id` (with `live`), replays, approvals, audit, settings.

**Live vs recorded agents:** only `refund-agent` is live (`LIVE_AGENT_SLUGS` in `@rogue-agent/db`).
`returns-agent` and `chargeback-agent` are seeded synthetic history (`packages/db/src/fleet.ts`); the UI labels them and
hides run/replay controls. Always look agents up by slug, never "first agent".

## Done
- Full loop verified live (before the latest UI work): bad refunds → incident → approval ~14 s → freeze ~6 s →
  model report; frozen refunds get `TOOL_BLOCKED`, reads still work. Expired and stale-version approvals drilled.
- Counterfactual replay (backend verified live, UI built).
- Guard behind the API, fail closed; `WRITE_TOOL_ANOMALY` signal; prompt-injection escaping.
- Console redesign, then polish: incident outcome scoreboard, console-wide approval strip + tab title,
  live investigation timers, 3-agent fleet table.
- `docs/demo-script.md` (predates the fleet and scoreboard).

## Left to do, in order
Console redesigned 2026-12-10 (uncommitted): new layout and visual system on every console page and login, landing
untouched. Design rules are in `AGENTS.md`; new files: `apps/web/lib/labels.ts`. Live run passed through rollback and
unfreeze. Fixed: unfreeze returned 409 (wrong control lookup in `routes/actions.ts`) and reopened resolved incidents;
`pnpm test` 93/93. That run's investigator report fell back (PARTIAL), and TrueForge crashed once under Groq 429s.

Next cycle started 2026-12-10 (uncommitted): `docs/gap-report.md` lists what is implemented, partial and missing.
Phase 1 done: atomic approval decisions, rollback target validation, interrupted-investigation recovery, tenant
isolation test, API-level lifecycle test (`apps/api/test/lifecycle.test.ts`); forgiving report parser that stores
validation errors on the investigation. Phase 2 done: structured config diff (`packages/shared/src/config-diff.ts`),
facts must cite refs the model was shown, confidence optional and shown as words, report `origin` MODEL/RULES_FALLBACK.
Phase 3 done: evidence provenance (`packages/db/src/evidence.ts`, additive migration `20261210000000_evidence_provenance`,
applied to the dev DB 2026-12-10; if a DB lacks it, capture is skipped with a warning). Phases 4–5 done: replay experiments and fix checks (`packages/replay/src/{experiments,remediation}.ts`,
migration `20261210120000_replay_experiments_remediation`), learned baselines and loop/tool-error/latency signals
(`apps/api/src/services/{baselines,drift-detector}.ts`). Both migrations are applied to the dev DB. Engineering audit in `docs/engineering-audit.md` (3 bugs fixed: resolved-incident recurrence, audit chain forks, stranded replays). `pnpm test` 134/134. The `incident-triage` skill is pushed (`a52f8c1`) and pinned by `ROGUELENS_SKILL_REF` in `.env`.
**Live investigation passed** (14:39, MODEL report, 4 cited facts). The skill does **not** load: TrueForge needs a sandbox
for skills. Optional NVIDIA fallback for Groq's daily limit: `FALLBACK_*` in `.env`, see `scripts/groq-relay.mjs`. Built but unverified: the `incident-triage` skill
(`skills/incident-triage/SKILL.md`); TrueForge loads skills only from GitHub, so it needs a push first.

Done 2026-12-10 (committed in 8b52cf5): the whole plan. Overview names the blocked amount once frozen, page titles, loading
skeleton, landing button to `/app`, demo script updated. **Live rehearsal passed** (6 v1 → v2 → 8 v2 → approval ~25 s →
freeze → complete report → 4 more cases, ₹9,897 blocked). Fixed from it: incident headline counted all decisions
instead of bad refunds; the `(n) Approval needed` tab prefix vanished on navigation; mobile fleet table hid the state.

Also fixed: Neon refused a read mid-run, which was recorded as a wrong denial and leaked a server path. Read tools
now retry once, then return `DATA_UNAVAILABLE`. The impact finding counts refunds separately from other wrong decisions.
`pnpm test` 91/91. These two fixes have not been run through a live investigation.

Left: the user commits.

Full plan: `~/.claude/plans/plan-the-next-thing-peppy-muffin-of-6557d708-f8aa-4738-a7ae-522f37915ca8.md`.
Declined by the user: verify-the-fix step, postmortem export, fire-drill mode.

## Not working / unverified
- No known failing test or broken feature.
- Never seen live: mobile layout; scoreboard, approval strip and timers during a real investigation; some overview states.
- Not built: 5 of 10 planned `/evidence` tools, Daytona sandbox, MCP Skills, Playwright e2e.
- `packages/db/src/seed.ts:108` hashes tool names only, not real MCP schemas (marked shortcut).
- Releasing v2 uses a direct demo shortcut, not an approval (deliberate).

## Run it
Four terminals, in this order (`pnpm trueforge` never returns):
```
pnpm trueforge     # :8790 + relay :4300
pnpm dev:mcp       # :4100
pnpm dev:api       # :4000
pnpm dev           # :3000  → http://localhost:3000/app
```
Others: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm db:reset`
(needs `DEMO_MODE=true`). Env var names are in `.env.example`; values in `.env`.

## Gotchas
- Never print `.env` values. Login uses `DEMO_OPERATOR_EMAIL` / `DEMO_OPERATOR_PASSWORD`.
- Commits: user's identity, **no `Co-Authored-By` or AI attribution**, never push.
- Groq free tier: 8,000 tokens/min, so cases run one at a time, ~10–45 s each.
- Neon: first command after idle can fail; rerun. `pnpm test` once reported "no tests"; a rerun passed.
- Next 16: read `apps/web/node_modules/next/dist/docs/` before unfamiliar APIs.
- Files use CRLF; Python isn't available for scripted edits (use node).
