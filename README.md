# RogueLens

Incident response for **rogue AI agents**: agents in production that start making wrong decisions (for
example, approving refunds they shouldn't). RogueLens reads the agent's decision history, matches the bad
decisions to recent prompt and tool changes, names the likely cause, freezes the suspect tool until a human
approves, and produces a report a person can act on in under two minutes.

Built on [TrueForge](https://github.com/truefoundry/trueforge) for Code Relay 5.0 (Agentic AI & Automation).
Synthetic data only.

> Project rules, design decisions and current status live in [`AGENTS.md`](AGENTS.md). The design contract
> is [`docs/architecture.md`](docs/architecture.md) and the build plan is [`docs/plan.md`](docs/plan.md).
> Read `AGENTS.md` first. This README only covers getting the project running.

## Repository layout

```text
apps/
  web/                Next.js console (/app) and landing page (/)
  api/                Fastify API: detector, investigator, approvals, replay, spend breaker, postmortem
  mcp-server/         MCP tools: business (refund agent), evidence, control (freeze), replay (snapshot only)
packages/
  db/                 Prisma schema, migrations, seed and reset, guard, audit chain, evidence provenance
  shared/             Zod schemas, refund policy, redaction, error codes
  trueforge-adapter/  The only code that imports the TrueForge SDK
  replay/             Decision snapshots, counterfactual replay, fix checks
agents/refund-agent/  v1 and v2 configs of the monitored agent (v2 carries the flaw)
fixtures/             Synthetic customers, orders, cases and expected outcomes
skills/               incident-triage SKILL.md (does not load yet: TrueForge needs a sandbox)
scripts/              pnpm demo (whole stack), TrueForge launcher, Groq relay with fallback
docs/                 Architecture, plan, demo script, audit, submission facts
```

## What you need before you start

Nothing secret is committed, so each teammate sets up their own copy of these. All are free.

| Need | Why | Where |
|---|---|---|
| **Node 24** and **pnpm 12** | Runtime and package manager (`packageManager` is pinned to pnpm 12.26.0) | `corepack enable` then `corepack prepare pnpm@12.26.0 --activate` |
| **A Neon Postgres project** | The database. Docker is not used. | [neon.tech](https://neon.tech) free tier |
| **A Groq API key** | Model provider for both agents | [console.groq.com/keys](https://console.groq.com/keys) free tier |

You do **not** need Docker, a TrueForge account or a TrueForge token. TrueForge runs locally with login off.

> Use your **own** Neon project. The demo has a "Reset demo" button and `pnpm test` wipes its database, so
> sharing one database means teammates delete each other's runs.

## Setup (about 10 minutes)

### 1. Install

```bash
pnpm install
```

This also generates the Prisma client (`packages/db/src/generated`, gitignored). If `pnpm install` complains
about ignored build scripts, the allow-list is already in `pnpm-workspace.yaml`; don't change it.

### 2. Create your `.env`

```bash
cp .env.example .env
```

`.env` is gitignored. **Never commit it, and never paste its values into issues, chat or screenshots.** Fill in:

| Variable | What to put |
|---|---|
| `DATABASE_URL` | Neon **pooled** connection string (host contains `-pooler`), database `rogue_agent` |
| `DIRECT_DATABASE_URL` | Neon **direct** connection string (no `-pooler`), same database. Used for migrations. |
| `TEST_DATABASE_URL` | Direct string for a **second** database named `rogue_agent_test`. Tests reset it. |
| `GROQ_API_KEY` | Your Groq key |
| `DEMO_OPERATOR_PASSWORD` | Any password you choose. It is what you type on the login page. |
| `AUTH_COOKIE_SECRET` | A random string (generate below) |
| `MCP_INTERNAL_TOKEN` | A random string, 16+ characters (generate below) |

Generate the two random values:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Everything else in `.env.example` (ports, model ids, `DEMO_MODE=true`) already has a working default. Leave
`TRUEFORGE_TOKEN` empty.

In Neon: create the project, add a second database called `rogue_agent_test`, then copy each connection string
from the **Connect** dialog (toggle "Pooled connection" on for `DATABASE_URL`, off for the other two).

### 3. Create the tables and demo data

```bash
pnpm db:migrate     # applies the committed migration
pnpm db:seed        # 38 synthetic support cases, refund-agent v1 and v2, the demo operator
```

Both are safe to re-run. `pnpm db:reset` wipes the demo workspace and re-seeds it (needs `DEMO_MODE=true`).

### 4. Check everything works

```bash
pnpm typecheck
pnpm test           # expect 55 passing; the database suites need TEST_DATABASE_URL
```

## Running it

The project is four local processes. The simplest way is one command, which starts all four, labels their logs and
restarts any that crashes (Ctrl+C stops them all):

```bash
pnpm demo
```

To work on the code with file watching instead, open **four terminals** at the repo root and start them in this order:

```bash
pnpm trueforge      # 1. TrueForge agent runtime on :8790, plus the Groq relay on :4300
pnpm dev:mcp        # 2. Business + control MCP server on :4100
pnpm dev:api        # 3. Fastify API on :4000
pnpm dev            # 4. Next.js web app on :3000
```

Then open **http://localhost:3000/app** and sign in with `operator@demo.roguelens.local` and the
`DEMO_OPERATOR_PASSWORD` you set.

The first `pnpm trueforge` downloads TrueForge through `npx`, so it takes a minute. Its data lives in
`.trueforge/` (gitignored).

### Walking through the demo

The **Overview** page has a four-step runbook that drives the real backend:

1. **Run 6 cases on v1.** The refund agent follows policy.
2. **Release v2.** One prompt line changes: GOLD customers are refunded without the policy check.
3. **Run 8 cases on v2.** Some refunds now break policy.
4. **Open the incident** RogueLens raised on its own, then press **Investigate**.

The investigator pauses and asks for approval to freeze `issue_refund`. Write a reason and **Approve**. Then
run another v2 case: its refund is refused. From the incident page you can also request a rollback to v1 or
an unfreeze, and each of those needs an approval too.

Cases run one at a time on Groq's free tier (8,000 tokens per minute), so expect about 10–45 seconds each.
The relay retries rate limits for you.

There is also a command-line runner that scores decisions against the ground truth:

```bash
pnpm --filter @rogue-agent/api run:cases -- --version v2 --limit 10
pnpm --filter @rogue-agent/api run:cases -- --cases case_019,case_020 --version v1
```

## Repo layout

| Path | What it is |
|---|---|
| `apps/web` | Next.js 16 app: landing page, `/login`, operator console under `/app` |
| `apps/api` | Fastify API: auth, flight recorder, drift detector, investigator, approvals |
| `apps/mcp-server` | MCP server the agents call (`/mcp` business tools, `/control` containment) |
| `packages/db` | Prisma 7 schema, migration, seed, audit log, blast radius, containment |
| `packages/shared` | Zod schemas, error codes, refund policy, report contract |
| `packages/trueforge-adapter` | The only place the TrueForge SDK is imported |
| `fixtures/`, `agents/` | Synthetic cases and the refund-agent v1/v2 prompts |
| `scripts/` | TrueForge launcher and the Groq relay |

## Things that will trip you up

- **Restart `pnpm dev` after any `pnpm install` that changes the lockfile.** Next.js can end up serving two
  copies of itself and show "Could not validate 'instant'" or a client-manifest error. Stop the dev server,
  delete `apps/web/.next`, start again.
- **Port already in use (8790, 4000, 4100, 3000).** A previous run is still alive. On Windows:
  `netstat -ano | findstr :8790`, then `taskkill /PID <pid> /T /F`. Stopping `pnpm trueforge` can leave the
  TrueForge process behind.
- **Groq `429` or runs that fail partway.** Free-tier limit. The relay waits and retries; a long batch just
  takes longer. Don't start two batches at once.
- **First database call is slow or `pnpm test` fails in setup.** Neon free-tier compute sleeps after about
  five minutes. Run the command again.
- **The SSL-mode warning from `pg`** when connecting to Neon is harmless.
- **A run stuck as "running"** means the API died mid-run. `pnpm db:reset` clears it.
- **TrueForge's local sandbox does not run on Windows.** Sandboxed code execution would need Daytona. It is
  not built yet.
- **After changing `DEMO_OPERATOR_PASSWORD`,** run `pnpm db:reset` so the stored hash matches.

## Working on the project

- Only synthetic or anonymized data. No real customer data or logs.
- No secrets in git: keep them in `.env`. `.env.example` holds placeholders only.
- Commits use **your own git identity**, with **no `Co-Authored-By` or other AI attribution** in commits or PR
  descriptions. AI tools never push; commit locally and push yourself.
- Keep RogueLens an agent that investigates and acts. Don't turn it into a chatbot or plain RAG.
- When a design decision changes (models, tools, approval points, failure handling), record it in `AGENTS.md`.
- To change the database schema: edit `packages/db/prisma/schema.prisma`, then
  `pnpm --filter @rogue-agent/db migrate:dev`.

## Not built yet

Counterfactual replay, the Daytona sandbox, MCP Skills and Playwright end-to-end tests. See `AGENTS.md`
("Resume here") for the current status and next steps.

## License

See [`LICENSE`](LICENSE).
