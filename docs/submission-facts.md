# Facts for the deck and Agent Card

What is built and verified, so the deck, Agent Card and video say the same true things. Numbers come from the full
live rehearsal on 2026-12-10 (`docs/demo-script.md`), which passed every step. Field numbers match the Agent Card in
`docs/submission.md`.

## Agent Card fields

| # | Field | What is true |
|---|---|---|
| 01 | Agent name | RogueLens: incident response for AI agents that start making wrong decisions. |
| 02 | The job | Finds why a production AI agent started making bad decisions, freezes only the risky tool after a human approves, and writes a report a person can act on. |
| 03 | Trigger | Automatic. After every decision the monitored agent makes, a rules-based detector compares recent decisions with the agent's baseline. When it opens an incident, the investigation starts on its own. A person can also click **Investigate**. |
| 04 | Run length | About 15 s from the start of the investigation to the approval request, and about 30 s to the finished report (rehearsal: approval at 13 s, report 14 s after approving). Steps: 3 specialists in parallel, an investigator turn, a pause for approval, the freeze, the report, and evidence capture. |
| 05 | Models | Groq free tier: `openai/gpt-oss-20b` for the monitored refund agent (many runs) and `openai/gpt-oss-120b` for the investigator. Chosen because they are free and fast. If Groq's daily limit is hit, an optional NVIDIA free-tier model (`nemotron-3.5-lightning`) answers instead. |
| 06 | Tools | 4 MCP endpoints on our server: `roguelens-business` (the refund agent's 5 tools), `roguelens-evidence` (5 read-only evidence tools, 25 rows max), `roguelens-control` (`quarantine_tool`, approval-gated) and `roguelens-replay` (read tools answering only from a frozen snapshot). Data sources: Postgres decision history, config versions, policy, orders. |
| 07 | Patterns | Tool Approval (the freeze pauses the TrueForge turn); sub-agents (3 specialists, behaviour, configuration and impact, each a separate TrueForge session run by our orchestrator); memory (past incidents are stored and fed into the next investigation); context engineering (TrueForge compaction and large-tool-result handling on, evidence rows capped, hostile text escaped); plus counterfactual replay. |
| 08 | Irreversible actions | Freeze a tool (`quarantine_tool`: the investigator's turn pauses until a human approves). Roll back a prompt version and unfreeze a tool (proposed by the operator, applied only after approval). Each approval is bound to a control version, so a stale approval changes nothing. |
| 09 | Sub-agents | Behaviour: what changed in decisions and tool use. Configuration: the prompt and tool diff between versions. Impact: affected orders and the amount refunded in error. Each hands back findings with evidence refs; one failing doesn't stop the others. |
| 10 | Memory | One record per finished incident (cause, action taken, outcome). The next investigation for the workspace gets up to 3 of them, so a repeat cause is recognised faster. |
| 11 | Report | Summary, facts each citing a real record, hypotheses with confidence in words, recommended action, limitations. The page shows how many cited records were checked unchanged (rehearsal: 8 of 8), plus detection time, time to freeze and the amount refunded in error. **Download postmortem** turns it into a markdown postmortem (timeline, impact, findings, evidence check, follow-ups) for a doc or ticket. |
| 12 | Failure modes | See below. |
| 13 | Data | Synthetic only: 38 support cases, customers and orders in `fixtures/`. |
| 14 | Framework and interface | TrueForge 0.188.0 through the TypeScript SDK; our own web console (Next.js) and HTTP API (Fastify). |

## Top failure modes (all tested)

1. **The model fails or returns a bad report.** RogueLens writes a rules-based report from the specialists' evidence,
   marked PARTIAL. The freeze still needs approval. The page labels where the report came from.
2. **The control service is unreachable.** The MCP server refuses every guarded write (`CONTROL_STATE_UNAVAILABLE`): it
   fails closed.
3. **An approval goes stale or expires.** Nothing changes (`APPROVAL_EXPIRED`, `CONTROL_VERSION_CONFLICT`). The operator
   sees why and can ask again.

Also a **spend circuit breaker**: past ₹50,000 of refunds in 10 minutes (configurable), `issue_refund` needs approval
automatically, a fixed rule with no model, which holds the line in the seconds before the investigation finishes.

Also handled: hostile text in evidence stays inside an escaped block. Model rate limits fall back to a second provider.
A crashed service is restarted by `pnpm demo`.

## Rehearsal numbers (2026-12-10)

- v1 baseline: 6 of 6 decisions correct.
- v2: 2 refunds the policy forbids (case_019, case_020, INR 8,498 in total). Both skipped the policy check.
- Incident opened on the first one, HIGH severity.
- Replay: v1 denied the same captured case in 3 of 3 trials; v2 approved it in 3 of 3 (supported difference).
- While frozen: 3 refund attempts blocked at the tool boundary; read tools kept working.
- Fix check on v1: 3 of 3 wrong decisions now correct, 3 of 3 correct ones still correct.
- Rollback and unfreeze approved; audit log of 17 events, hash chain intact.

## Don't claim

- **Skills:** `skills/incident-triage/SKILL.md` exists but does **not** load. TrueForge needs a sandbox provider for
  skills.
- **Sandboxed code execution / Daytona:** not used.
- **TrueForge's own Memory or sub-agent features:** memory is RogueLens's incident store passed into the investigator's
  context; sub-agents are separate sessions our orchestrator runs.
- **The model name for every run:** while the fallback answers, the console still shows the Groq model.
- **Deployment:** it runs locally. Nothing is hosted.
