# Implementation status

Tracks `implementation 2.md`. Date: 2026-12-11. Base commit: `20a54b0`, plus uncommitted changes listed below.

Levels: **unit** (automated, no dependencies), **integration** (real API and test database, TrueForge scripted),
**runtime** (launched and observed). Nothing is production-verified. There are no browser E2E tests.

## Baseline (before changes)
- `pnpm typecheck`: pass. `pnpm lint`: 0 errors, 2 old warnings.
- `pnpm test`: 136 passed, 2 failed, 6 skipped, 1 suite hook timeout.
  - 2 of the 3 failing files could not reach Neon; both passed on rerun.
  - `remediation.test.ts` stranded-replay test needed a running TrueForge. Fixed by stubbing registration.

## After changes
`pnpm test`: 155 of 155 passed (27 files). `pnpm typecheck` passes, `pnpm lint` has 0 errors.

## Features
| Area | State | Verified |
|---|---|---|
| Flight recorder, drift detection, learned baselines | Implemented | integration; runtime (rehearsal 2026-12-11, per HANDOFF) |
| Auto investigation, rules fallback, evidence provenance | Implemented | integration; runtime (rehearsal) |
| Approval, freeze, rollback, unfreeze, spend breaker, audit chain | Implemented | integration; runtime (rehearsal) |
| Replay, single-factor experiments, fix check | Implemented | integration; runtime (rehearsal) |
| Structured config diff, postmortem export | Implemented | unit and integration |
| Provider/model attribution (§B1) | Partial, new | unit; typecheck, web build; runtime on the Groq path |
| Generic telemetry ingestion, runtime adapters, SDK (§D) | Missing | |
| Refund logic behind a domain adapter (§3.3) | Missing | |
| Full lifecycle check (§7.2) | Implemented as `pnpm lifecycle`, through the API | runtime. No browser (Playwright) suite |
| Identity and tenant boundaries (§C1, C2) | Partial | integration: cross-workspace operator, cross-agent execution, snapshot, trace and approval |
| Approval lifecycle (§C3) | Implemented | integration: concurrent decisions, expiry, tampering, wrong tool or agent, single use |

## Runtime check, 2026-12-11 (`pnpm demo`, Groq)
v2 released, case_019 and case_023 run, incident `POLICY_INELIGIBLE_REFUND` opened, investigation paused for approval,
replay SUPPORTED_DIFFERENCE with 6 of 6 trials recorded as served by `groq openai/gpt-oss-20b`, no fallback.
The fallback path itself has only unit coverage.

Later the same day `pnpm lifecycle` passed end to end with Groq at its daily limit, so the NVIDIA fallback answered:
freeze approved, a refund blocked while frozen, report naming the fallback model, rollback, unfreeze, incident resolved,
recovery run, postmortem. Replay gave NO_DIFFERENCE and the fix check INCONCLUSIVE on that model, both labelled.

## Fixed on 2026-12-11
- `issue_refund` and `escalate_case` accepted another agent's execution id (a refund was paid and recorded against
  that run). Writes now require an execution of the calling agent.
- `/replay` served a snapshot to any agent in the workspace. It is now limited to the agent that owns it.

## Rulings
- **MCP identity headers** are trusted only behind the internal bearer token, on a localhost server whose caller is
  TrueForge as configured by the API. Upgrade path: the API signs the identity and the MCP server verifies it.
- **Investigator statuses (§B4)** are not migrated: investigation status plus the report's `status`, `origin` and
  `fallbackModel` already distinguish completed, partial, fallback and failed.

## Known operational risks
- Neon's free tier intermittently refuses connections; demo reset or a page load can return 500. Retry works.
- TrueForge keeps its own copy of the Groq key. After changing `GROQ_API_KEY`, restart and click Run cases (or run the
  adapter smoke test) before running a single case, or it fails with 401.

## Model attribution
The Groq relay can answer with a fallback model when Groq is rate limited. The relay now reports when it did
(`GET /_relay/stats`), and:
- a replay trial stores the model that served; a replay that mixed models, or tests the model itself, is
  INCONCLUSIVE; if every trial used the same fallback, the verdict stands and says so;
- a fix-check case answered by a fallback is INCONCLUSIVE;
- the investigation report and postmortem name the fallback model;
- a monitored run gets a `roguelens.model_fallback` event.

Limits: detection is relay-wide, so concurrent traffic can mark a clean run (never the reverse). A relay restart
forgets earlier fallbacks. Token usage, request ids and retry counts are not recorded. The relay must be restarted
to serve the new endpoint. The `roguelens.model_fallback` event is stored with source `TRUEFORGE` although
RogueLens writes it.
