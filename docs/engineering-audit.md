# Engineering audit (2026-12-10)

Scope: the whole repo after Phases 1–5 (uncommitted work included). Method: read every API route and the services behind
them for tenant scoping, approval invariants, side effects and secret handling; measured the dev data before designing
monitoring signals; reproduced each bug with a failing test before fixing it. Checks after the fixes: `pnpm test` 133/133,
`pnpm typecheck` 0 errors, `pnpm lint` 0 errors (2 old warnings), `pnpm --filter web build` passes.

## Fixed in this audit (each with a test that failed first)

| # | Severity | Finding | Fix | Test |
|---|---|---|---|---|
| 1 | Important | A rogue version that came back after its incident was resolved was folded into the **resolved** incident (same dedupe key, status untouched): the recurrence raised no new incident and no alert. | `runDriftDetection` retires a closed incident's key and only judges decisions made after it closed, so a recurrence opens a new incident and old evidence never reopens one. | `monitoring.test.ts` "a recurrence after an incident was resolved…" |
| 2 | Important | Concurrent `appendAudit` calls read the same previous event and **forked the hash chain**; events in the same millisecond also tied on a random id. The audit page then shows broken links, which reads as tampering. | Per-workspace `pg_advisory_xact_lock` around the append, and strictly increasing `occurredAt`. | `packages/db/test/audit.test.ts` (12 concurrent appends stay one chain) |
| 3 | Important | A replay whose in-process trials were lost to an API restart (`tsx watch` restarts on every edit) stayed unclassified forever, **disabling the Replay button for that incident** and showing "running" indefinitely. | Starting a replay closes unclassified cases older than 15 min as FAILED ("Interrupted"); the UI and `GET /api/replays/:id` stop treating them as live. Fix checks have the same rule, and the UI no longer lets a stranded check block the button. | `remediation.test.ts` "a replay stranded by a restart…" |

## Found by the live run (2026-12-10, afternoon)

- **Fixed:** the batch picker counted FAILED runs as already run, so a case that hit a model error could never be rerun
  without resetting the demo. FAILED and CANCELLED runs are now retried (`batch.test.ts`).
- **Open, high demo risk:** Groq's free tier allows 200,000 tokens a day for `gpt-oss-20b`, and it ran out during the
  run (11 of 14 cases failed). A full demo pass is about 24 refund-agent runs, which by estimate is most of a day's
  allowance, so don't rehearse on the day you record.
- **Open:** on that daily limit Groq answers `x-should-retry: false`, but `scripts/groq-relay.mjs` still retries for 3
  minutes, and TrueForge reports it as "Headers Timeout". Passing such a 429 straight through would show the real cause.

## Second live run (2026-12-10, 14:39)

One v2 case (`case_019`) issued the ineligible refund, an incident opened, the investigator paused for approval, the freeze
applied, and a MODEL report came back COMPLETE with 4 facts, all citing real records; 6 of 6 cited records verified; audit
chain linked. One request fell back to NVIDIA when Groq was rate limited. This closes finding #4 except the skill:

- **Open: the `incident-triage` skill never loads.** TrueForge 0.188.0 rejects `preload` for git skills, and git skills
  also need a sandbox provider, which on Windows means Daytona. The investigation runs without it (as designed). Don't
  list the skill as a working capability unless Daytona is set up.

## Full rehearsal and pre-submission pass (2026-12-10 evening, 2026-12-11)

- **Full rehearsal passed** (second attempt, mostly on the NVIDIA fallback): v2's 2 bad refunds, incident, MODEL report,
  8 of 8 evidence verified, replay SUPPORTED_DIFFERENCE (3+3), 3 refunds blocked while frozen, fix check PASSED,
  rollback, unfreeze, audit chain linked.
- **First attempt failed because the MCP server died** with no stack trace (TrueForge: ECONNREFUSED 127.0.0.1:4100), so
  the investigator fell back to rules and replay failed. Not root-caused; mitigated by `pnpm demo`, which runs the
  services without file watching and restarts any that exits (verified by killing the MCP server: back in about 5 s).
- **Neon blips give a 500** on a status request (P1001 in `requireAuth`). The console's polling retries; scripts must too.
- **Landing page claims corrected** after the landing merge: the replay section said "in a sandbox" and quoted
  "34 of 37 bad refunds", which the demo doesn't produce. It now states the real case_019 result.
- **Investigation now starts automatically** when the detector opens an incident (`autoInvestigate`, tested in
  `lifecycle.test.ts`). Known limit: two executions finishing at the same instant could both start one; batches run
  cases one at a time, so the demo can't hit it.

## Open findings, most severe first

| # | Severity | Finding | Recommendation |
|---|---|---|---|
| 4 | Needs runtime verification (highest demo risk) | The Phase 2 evidence-ref filter, the forgiving report parser and evidence capture have never seen real `gpt-oss-120b` output; if the model rewrites refs, a report can say COMPLETE with zero facts. The `incident-triage` skill never loads until `SKILL.md` is pushed and `ROGUELENS_SKILL_REF` set. | One live investigation after Reset demo; push the skill alone first. |
| 5 | Medium | `POST /api/auth/login` has no rate limit or lockout (scrypt slows guessing but doesn't stop it). The demo operator password was once pasted in chat. | Add `@fastify/rate-limit` on the login route before any public deployment; rotate the password after the deadline. |
| 6 | Medium | Batches, replays, fix checks and investigations run in-process with no job queue; a restart loses the work and only staleness rules (15 min) recover it. | Acceptable for the demo; a durable queue (or resume-on-boot for replays and fix checks, which are already resume-safe) later. |
| 7 | Medium (test infra) | All DB suites share one Neon test database; a dropped connection or Neon cold start fails a whole file. Twice in this session the suite failed for that reason alone (one native worker crash, one "can't reach database"), passing on rerun. | Retry connection errors in `createPrisma` for tests, or a local Postgres for CI. |
| 8 | Low | `GET /api/agents/:id/batch` is not workspace-scoped: any signed-in operator can read batch progress counts for an agent id from another workspace (ids are random UUIDs; only counts leak). | Key the in-memory map by workspace + agent, or check the agent's workspace. |
| 9 | Low | A replay's `sourceExecutionId` is checked against the workspace only, not against the incident's agent or suspect version. | Add `agentId: incident.agentId` to that lookup. |
| 10 | Low | Starting a fix check is check-then-insert; two simultaneous POSTs can start two checks (the UI disables the button while one runs). | A partial unique index on `(incidentId) WHERE status = 'RUNNING'`. |
| 11 | Low | Tool schemas are fingerprinted by name only, so a changed argument schema would not show in the configuration diff. | Hash each tool's JSON schema into `toolSchemaHash`. |
| 12 | Info | Each audit append is now its own transaction (one extra round trip to Neon). | Fine at demo volume. |

## Verified, no change needed

- Every `/api/*` read and action except #8 looks records up by `workspaceId`, or through a parent that was; the cross-tenant test
  covers incidents, agents, approvals, decisions, evidence and fix checks.
- The internal guard route and the MCP server compare the bearer token with `timingSafeEqual`; MCP rejects tokens under 16
  characters; replay MCP answers only from a snapshot in the caller's workspace.
- Replays and fix checks never get a write tool (`readOnlyTools`, tested), and fix checks never create or decide approvals
  (tested).
- The freeze still needs both the paused TrueForge approval and a stored APPROVED request; rollback and unfreeze are
  operator-proposed and approved (lifecycle test).
- Session cookies are HttpOnly, SameSite=Lax, Secure in production; only `sha256(token)` is stored.
- Secrets: `.env` stays gitignored; audit payloads pass through `redact()`; `/api/settings` returns no secret values.
