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

**Current code:** a pnpm workspace (`pnpm-workspace.yaml`) with one app, `apps/web`: Next.js 16 App
Router + Tailwind v4. It only has the public landing page so far (`app/(public)/page.tsx`; the hero lens
and the scroll-driven investigation are client components in `components/landing/`). Design tokens from architecture.md §2.4 live in `app/globals.css`.
Next 16 differs from older versions; read `apps/web/node_modules/next/dist/docs/` before using
unfamiliar APIs. From the repo root: `pnpm install`, `pnpm dev` (http://localhost:3000), `pnpm build`,
`pnpm lint`. No test runner is set up yet.

**Not decided yet:** models and which MCP Skills. Record them here once decided.
