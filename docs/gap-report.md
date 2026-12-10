# Gap report (2026-12-10)

Checked against the code at `2144fe8` plus uncommitted work (forgiving report parser, `incident-triage` skill wiring).
"Verified live" claims in HANDOFF were not trusted; the last live run (2026-12-10 morning) is the only one this
report relies on, and it is marked where used.

## IMPLEMENTED (code and tests agree)

| Area | Where | Evidence |
|---|---|---|
| Operator auth, hashed session tokens | `apps/api/src/routes/auth.ts`, `plugins/require-auth.ts` | `apps/api/test/auth.test.ts` (6 tests) |
| Tenant scoping on every id lookup | `routes/console.ts`, `routes/actions.ts`, `routes/agents.ts` (`workspaceId` in every `findFirst`) | `console-routes.test.ts` "never lets an operator of another workspace read or act on this one" |
| Atomic approval decisions (Phase 1) | `routes/actions.ts` decision route: conditional `updateMany({ status: PENDING })` | `console-routes.test.ts` "records two simultaneous decisions on one approval exactly once" |
| Rollback target must be the incident's own agent (Phase 1) | `routes/actions.ts` `POST /api/incidents/:id/approvals` | `console-routes.test.ts` "refuses a rollback to a version that belongs to another agent" |
| Interrupted investigation recovery (Phase 1) | `investigator.ts` `startInvestigation` (`STALE_INVESTIGATION_MS`, status `INTERRUPTED`) | `console-routes.test.ts` "replaces an investigation that lost its process" |
| Incident lifecycle, API level (Phase 1) | `apps/api/test/lifecycle.test.ts`: scripted TrueForge; real API, DB, guard, approvals | detect → investigate → approval pause → freeze → COMPLETE report → guard blocks → rollback → unfreeze → RESOLVED |
| MCP trusted identity from headers only, bearer token | `apps/mcp-server/src/server.ts`, `readIdentity` | `apps/mcp-server/test/server.test.ts` ("rejects calls without trusted identity headers", "never model-supplied arguments") |
| Guard fails closed (API down, DB error, missing row, nonsense answer) | `apps/mcp-server/src/guard.ts` `httpGuard`; `packages/db/src/guard.ts` `evaluateGuard` | `server.test.ts`, `apps/api/test/guard-route.test.ts` |
| Approval expiry and stale control version | `routes/actions.ts` `POST /api/approvals/:id/decision` | drilled live 2026-12-09; **no automated test** |
| Unfreeze after rollback keeps incident RESOLVED | `routes/actions.ts` `settleIncident`, `applyDirect` | `console-routes.test.ts` (approve + reject) |
| Freeze only via approved request (two independent locks) | `apps/mcp-server/src/tools/control.ts`, `packages/db/src/containment.ts` `executeApprovedQuarantine` | `business-tools.test.ts`, live run |
| Replay has no write tools and answers from the snapshot | `packages/replay/`, `apps/mcp-server/src/tools/replay.ts` | `replay-tools.test.ts`, `classifier.test.ts` |
| Deterministic drift signals with min sample size | `apps/api/src/services/drift-detector.ts` `evaluateSignals` | `drift-detector.test.ts` (9 tests) |
| Hash-chained audit log | `packages/db/src/audit.ts` `appendAudit` | seed tests; UI checks chain breaks |
| Prompt-injection isolation of evidence | `investigator.ts` `investigatorPrompt` | `investigator.test.ts` |

| Structured config diff (Phase 2) | `packages/shared/src/config-diff.ts` `diffConfigVersions`, `diffLines` (ordered LCS); used by `configurationSpecialist` | `packages/shared/test/config-diff.test.ts`: prompt order and duplicates, model, params, context, tool allowlist, policy |
| Facts must cite evidence the model was shown (Phase 2) | `investigator.ts` `parseModelReport`; fallback facts carry their specialist's refs | `investigator.test.ts`, `lifecycle.test.ts`: an invented ref is dropped and the claim moves to `limitations` |
| Confidence is never shown as a probability (Phase 2) | schema: `confidence` optional and documented as uncalibrated; parser no longer invents 0.5; fallback has none; incident page shows Strong / Moderate / Weak / Not rated | `investigator.test.ts` |
| Model vs rule-based report (Phase 2) | `InvestigationReport.origin` (`MODEL` / `RULES_FALLBACK`), set by RogueLens after the model's fields; report-level `limitations` | `investigator.test.ts` "origin … set by RogueLens, never by the model" |

| Evidence provenance contract (Phase 3) | `packages/db/src/evidence.ts`: `resolveEvidence` (tenant-scoped, per-kind hash of non-lifecycle fields, source, reliability, redaction), `captureEvidence` (append-only, before the report is visible), `verifyEvidence`; migration `20261210000000_evidence_provenance` (additive) | `packages/db/test/evidence.test.ts`; `lifecycle.test.ts` (cited records still verify after freeze, rollback, unfreeze) |
| Evidence links resolve to real records (Phase 3) | `GET /api/evidence?ref=`, `GET /api/incidents/:id/evidence`; incident page shows "N of M cited records verified" | `console-routes.test.ts` (tenant isolation covers both routes) |
| Recording completeness (Phase 3) | `executionCompleteness`: event sequence gaps, uncaptured decision inputs, tool calls without results, succeeded runs without end event or decision; feeds the behaviour specialist's missing evidence | `evidence.test.ts` |

| Replay experiments (Phase 4) | `packages/replay/src/experiments.ts`: VERSION_SWAP plus single-factor PROMPT_ONLY / MODEL_ONLY / PARAMS_ONLY / TOOLS_ONLY, offered only for factors that differ; stored on `ReplayCase.experiment` so resumes stay consistent; policy and context named as not replayable | `packages/replay/test/experiments.test.ts`, `remediation.test.ts` (unchanged factor → 400) |
| Fix check / remediation verification (Phase 4) | `packages/replay/src/remediation.ts`: candidate replayed once on up to 3 regression + 3 held-out snapshots, read tools only; PASSED needs every trial to decide and match ground truth; stranded checks marked INTERRUPTED; advisory, approves nothing. `POST/GET /api/incidents/:id/remediation-checks`, Replay tab panel | `remediation.test.ts` (pass, fail, inconclusive, stranded, concurrent 409, no write tools), mutation-checked |
| Agent-specific baselines (Phase 5) | `apps/api/src/services/baselines.ts` `learnBaseline`: new versioned row from one clean version's runs; refuses a suspect version, policy-breaking version or small sample. `POST /api/agents/:id/baselines`, Settings | `monitoring.test.ts` |
| Loop, tool-error and latency signals; signal vs incident severity (Phase 5) | `drift-detector.ts`: `evaluateToolLoop`, `evaluateToolErrors` (DENIED excluded), `evaluateLatency` (LOW only, needs a learned baseline), `incidentSeverity`; an open incident's trigger and severity are never lowered | `drift-detector.test.ts`, `monitoring.test.ts` (pins the demo: 6 v1 runs open nothing, v2's two GOLD refunds open one HIGH policy incident) |

## PARTIALLY IMPLEMENTED

| Gap | Where | What is missing |
|---|---|---|
| Investigator restart | `investigator.ts` `startInvestigation` | Recovery is lazy: a lost investigation is replaced only when someone clicks Investigate after 15 min. A paused approval resumes from its stored runtime. |
| Partial specialist failure | `investigator.ts` `runStep` | One retry then reported as missing evidence; **no test** of the fallback report with a FAILED specialist. |
| Configuration diff | `services/specialists.ts:61-80` `configurationSpecialist` | Prompt compared as a *set of trimmed lines* (order, duplicates and moved lines lost). Model id and policy id compared; model params, tool allowlist/schemas not compared. |
| Evidence `/evidence` MCP | `apps/mcp-server/src/tools/evidence.ts` | 5 of 10 planned tools. |
| Facts vs hypotheses | `packages/shared/src/report.ts` `InvestigationReport` | Distinct in the schema, but evidence refs are never checked to resolve to real records. |
| Confidence | `apps/web/components/console/incident.tsx:267` | LLM confidence drawn as a percentage bar ("85% evidential support"). Uncalibrated; reads as a probability. |
| Model vs fallback report | `investigator.ts` `finishWithFallback`; incident page | Fallback is labelled ("Built from specialist evidence"), but validation failures were not recorded until the uncommitted change. |
| Skills | `skills/incident-triage/SKILL.md`, `investigator.ts` `TRIAGE_SKILL` | Built, uncommitted; needs the file on GitHub before TrueForge can load it. Not verified. |

## NOT IMPLEMENTED

- Browser (Playwright) end-to-end test. The API-level lifecycle test covers the backend path.
- Daytona sandbox (TrueForge local sandbox does not run on Windows).

## NEEDS RUNTIME VERIFICATION

- Forgiving report parser: does gpt-oss-120b now produce a COMPLETE report? (Last live run fell back.)
- `incident-triage` skill loads in TrueForge and the retry-without-skill path works.
- TrueForge stability under Groq 429s (it crashed natively once on 2026-12-10).
- Read-tool retry → `DATA_UNAVAILABLE` (tested, never seen in a live investigation).

## What is left

Phases 1–5 are done (above; `pnpm test` 133/133; both migrations applied to the dev DB). Still to do:
- Apply the additive provenance migration to the dev database (`pnpm db:migrate`).
- One live investigation, the only test of the evidence-ref filter, the forgiving parser, the skill and evidence capture
  against real gpt-oss output.
- Not live-verified: a fix check and a single-factor replay against Groq (each costs quota).
