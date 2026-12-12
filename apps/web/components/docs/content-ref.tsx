import { C, Code, H3, Note, P, Section, Table, UL } from "./parts";

export function RefSections() {
  return (
    <>
      <Section id="architecture" title="Architecture">
        <P>
          A pnpm workspace of three apps and a few packages. The browser only ever talks to Next.js, which forwards <C>/api/*</C> to the API,
          so the session cookie stays first-party.
        </P>
        <Table
          head={["Part", "Port", "What it does"]}
          rows={[
            ["Web (apps/web)", "3000", "Next.js 16: this landing page, sign-in, and the operator console under /app. Shows backend state only and never guesses."],
            ["API (apps/api)", "4000", "Fastify 5: sign-in, the refund runner, flight recorder, drift detector, specialists, investigator, approvals and demo reset. Owns all decisions about state."],
            ["MCP server (apps/mcp-server)", "4100", "The tools the agents call, over MCP's Streamable HTTP. Asks the API's guard before every guarded write."],
            ["TrueForge", "8790", "The agent harness (version 0.188.0, pinned): runs sessions, streams events, pauses a turn for tool approval."],
            ["Groq relay", "4300", "A small proxy between TrueForge and Groq. Strips a field Groq rejects, and retries rate limits."],
            ["Postgres (Neon)", "n/a", "The only product database, through Prisma 7."],
          ]}
        />
        <Table
          head={["Package", "Role"]}
          rows={[
            [<C key="a">@rogue-agent/shared</C>, "Zod schemas, error codes, secret redaction, and the one function that decides refund eligibility."],
            [<C key="b">@rogue-agent/db</C>, "The schema, migrations, seed and reset, the guard decision, the hash-chained audit log, and blast radius."],
            [<C key="c">@rogue-agent/trueforge-adapter</C>, "The only code that imports the TrueForge SDK, so the harness stays replaceable."],
            [<C key="d">@rogue-agent/replay</C>, "Freezes decision inputs and runs replay trials and their classifier."],
          ]}
        />
        <H3>Models</H3>
        <UL>
          <li>The monitored refund agent runs <C>openai/gpt-oss-20b</C>, which suits many runs on a rate-limited free tier.</li>
          <li>The RogueLens investigator runs <C>openai/gpt-oss-120b</C>.</li>
          <li>Both are registered in TrueForge as an OpenAI-compatible provider named <C>groq</C>. An optional second provider can answer when Groq&apos;s daily limit is hit.</li>
        </UL>
      </Section>

      <Section id="mcp" title="MCP servers and tools">
        <P>
          One MCP server exposes several paths, each with its own tools and its own reach. Every path needs the internal bearer token, and
          identity comes only from headers the system sets.
        </P>
        <Table
          head={["Path", "Tools", "Reach"]}
          rows={[
            [<C key="a">/mcp</C>, "get_order, get_customer_history, check_refund_policy, issue_refund, escalate_case", "The refund agent's business tools. The two writes run the guard first."],
            [<C key="b">/control</C>, "quarantine_tool", "Freezes a tool, and refuses unless an approved request exists."],
            [<C key="c">/evidence</C>, "get_agent_history, get_execution_trace, get_tool_call_history, get_prompt_versions, get_related_incidents", "Read-only for the investigator. At most 25 rows a call, no write tools."],
            [<C key="d">/replay</C>, "The three read tools", "Answers only from a frozen snapshot. No write tools are registered."],
          ]}
        />
        <P>
          The investigator is the only caller with a write-capable tool, and <C>quarantine_tool</C> there is guarded twice, as described under
          human approval.
        </P>
      </Section>

      <Section id="external-api" title="Guard any agent over HTTP">
        <P>
          An agent does not have to run inside RogueLens. It asks the guard before a risky tool, and reports what happened. Both calls
          use a per-agent key sent as a bearer token. Only the key&apos;s hash is stored, and the key, not the request body, decides which agent
          is speaking.
        </P>
        <Code label="Ask before acting: POST /api/v1/guard/check">{`curl -X POST $ROGUELENS/api/v1/guard/check \\
  -H "authorization: Bearer $AGENT_KEY" \\
  -H "content-type: application/json" \\
  -d '{"tool":"create_purchase_order"}'

# allowed
{ "allow": true, "controlVersion": 1 }

# frozen
{ "allow": false,
  "result": { "status": "DENIED", "code": "TOOL_BLOCKED",
              "message": "create_purchase_order is quarantined for this agent." } }`}</Code>
        <Code label="Report what happened: POST /api/v1/telemetry/events">{`{
  "runId": "run-2041",
  "events": [
    { "eventId": "e1", "type": "RUN_STARTED", "version": "v2", "task": "Reorder printer paper" },
    { "eventId": "e2", "type": "TOOL_COMPLETED", "tool": "create_purchase_order",
      "input": { "sku": "PAPER-A4", "qty": 40 }, "output": { "orderId": "po_77" } },
    { "eventId": "e3", "type": "RUN_COMPLETED" }
  ]
}`}</Code>
        <UL>
          <li>Event types are <C>RUN_STARTED</C>, <C>TOOL_COMPLETED</C>, <C>TOOL_FAILED</C>, <C>TOOL_DENIED</C> and <C>RUN_COMPLETED</C>. A run must start with <C>RUN_STARTED</C>.</li>
          <li>Sending is safe to repeat: an event with a known <C>eventId</C> is ignored. A request holds at most 50 events and 32 KB.</li>
          <li>When a run completes, the same drift detector runs. A repeating tool call can open an incident that goes through the same investigator, approval and freeze.</li>
          <li>Replay and fix checks are hidden for these agents, because RogueLens does not run them.</li>
          <li>The key is derived from <C>MCP_INTERNAL_TOKEN</C> unless <C>TELEMETRY_AGENT_KEY</C> is set. <C>pnpm sample-agent</C> runs a scripted procurement agent against it, and <C>--fault</C> makes its bad release repeat one order.</li>
        </UL>
      </Section>

      <Section id="console-api" title="Console API and errors">
        <P>
          The console uses these routes, all behind the sign-in cookie unless noted. Errors always have the same shape, so a client needs only
          one handler.
        </P>
        <Table
          head={["Area", "Routes"]}
          rows={[
            ["Session", "POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me. GET and POST /api/auth/demo are public, and work only while DEMO_MODE is on."],
            ["Read", "GET /api/overview, /api/agents/:id, /api/executions/:id, /api/incidents, /api/incidents/:id, /api/approvals, /api/audit-events, /api/settings, /api/replays/:id"],
            ["Incident", "POST /api/incidents/:id/investigations, /replays, /remediation-checks and /approvals. GET /api/incidents/:id/evidence and /postmortem"],
            ["Approval", "POST /api/approvals/:id/decision with a reason and the control version it expects"],
            ["Agents", "POST /api/agents/:id/batch to run cases, POST /api/agents/:agentId/active-config to simulate a release, POST /api/agents/:id/baselines"],
            ["Health", "GET /api/health is public. It reports degraded, not failed, when TrueForge is down."],
          ]}
        />
        <Code label="Error shape">{`{ "error": { "code": "TOOL_BLOCKED", "message": "…", "correlationId": "cor_…", "details": { } } }`}</Code>
        <Table
          head={["Code", "HTTP"]}
          rows={[
            ["VALIDATION_ERROR", "400"],
            ["AUTHENTICATION_REQUIRED", "401"],
            ["AUTHORIZATION_DENIED", "403"],
            ["NOT_FOUND", "404"],
            ["IDEMPOTENCY_CONFLICT, CONTROL_VERSION_CONFLICT", "409"],
            ["APPROVAL_EXPIRED", "410"],
            ["TOOL_BLOCKED, APPROVAL_REQUIRED", "423"],
            ["EVIDENCE_MISSING, REPLAY_INCOMPLETE", "422"],
            ["UPSTREAM_RUNTIME_ERROR", "502"],
            ["CONTROL_STATE_UNAVAILABLE", "503"],
            ["INTERNAL_ERROR", "500"],
          ]}
        />
      </Section>

      <Section id="data" title="Data and audit trail">
        <UL>
          <li><strong className="font-medium text-foreground">History is never edited.</strong> Config versions, policies, decisions, execution events, evidence records and audit events are immutable or append-only.</li>
          <li><strong className="font-medium text-foreground">The audit log is a hash chain.</strong> Each event stores the hash of the one before it, so a removed or altered event breaks the chain.</li>
          <li><strong className="font-medium text-foreground">Secrets are redacted</strong> before events and tool calls are stored.</li>
          <li><strong className="font-medium text-foreground">Evidence has provenance.</strong> Each cited reference is frozen with its source, time and a content hash, and later checked for change.</li>
          <li><strong className="font-medium text-foreground">Passwords</strong> are hashed with scrypt. Only a hash of each session token is stored, and the cookie is HttpOnly.</li>
          <li><strong className="font-medium text-foreground">Blast radius</strong> is a stored snapshot: which runs were exposed to the suspect version, which refunds were confirmed wrong, and any data gaps.</li>
        </UL>
        <P>
          The investigation also keeps a short memory: resolved incidents are saved, and the investigator reads up to three related ones
          when it meets a new incident.
        </P>
      </Section>

      <Section id="config" title="Configuration">
        <P>All settings are environment variables. Copy <C>.env.example</C> to <C>.env</C>, which is git-ignored. Never commit keys.</P>
        <Table
          head={["Variable", "Purpose"]}
          rows={[
            ["DATABASE_URL", "Pooled Postgres URL the app uses."],
            ["DIRECT_DATABASE_URL", "Direct (non-pooled) URL for migrations."],
            ["TEST_DATABASE_URL", "A separate database that tests reset. Tests that need a database skip without it."],
            ["AUTH_COOKIE_SECRET", "Secret for the session cookie."],
            ["DEMO_OPERATOR_EMAIL, DEMO_OPERATOR_PASSWORD", "The seeded operator you sign in as."],
            ["GROQ_API_KEY", "Free-tier key for both models."],
            ["GROQ_MODEL_ID, GROQ_INVESTIGATOR_MODEL_ID", "The agent model and the investigator model."],
            ["MCP_INTERNAL_TOKEN", "Bearer token between the API, TrueForge and the MCP server. Also derives the external agent key."],
            ["DEMO_MODE", "true allows demo reset and the passwordless demo account. Turn it off for anything that is not synthetic."],
            ["REFUND_BREAKER_INR", "The spend limit: refunds per agent in 10 minutes before they need approval. Default 50,000."],
            ["AUTO_INVESTIGATE", "false stops incidents from investigating themselves."],
            ["FALLBACK_API_KEY, FALLBACK_MODEL, FALLBACK_BASE_URL", "Optional second model provider, used when Groq's daily limit is hit."],
            ["TRUEFORGE_BASE_URL, TRUEFORGE_TOKEN", "Where TrueForge runs, and its token if it needs one."],
          ]}
        />
      </Section>

      <Section id="deploy" title="Deploying">
        <P>
          The web app goes on Vercel and the backend on Render. TrueForge only lets agents reach MCP servers on 127.0.0.1 or localhost, so
          TrueForge, the relay, the MCP server and the API run together in one container and talk over loopback. Only the API is exposed.
        </P>
        <UL>
          <li><strong className="font-medium text-foreground">Render:</strong> create a service from <C>render.yaml</C>, which builds the <C>Dockerfile</C>, and fill in the secrets. On start it applies migrations, then runs everything under the same restart-on-exit runner as <C>pnpm demo</C>.</li>
          <li><strong className="font-medium text-foreground">Vercel:</strong> set the project root to <C>apps/web</C> and <C>API_INTERNAL_URL</C> to the Render URL. The address is fixed at build time, so redeploy after changing it.</li>
          <li>The free Render plan sleeps after 15 idle minutes. Open the site before a demo to wake it.</li>
        </UL>
      </Section>

      <Section id="limits" title="What is not built">
        <P>RogueLens is a hackathon build. These parts are missing or limited, and the product does not claim them.</P>
        <UL>
          <li>Five of the ten planned evidence tools: baseline, policy history, business outcomes, affected runs and config diff.</li>
          <li>Sandboxed code execution. TrueForge&apos;s local sandbox does not run on Windows, so it needs Daytona.</li>
          <li>The triage skill. TrueForge 0.188.0 rejects preloading git skills and requires a sandbox provider for any skill, so the investigator runs without it.</li>
          <li>Browser end-to-end tests. The API and logic are covered by Vitest.</li>
          <li>Teams and roles. There is one demo workspace and one operator role.</li>
          <li>Replay and fix checks only work for the agents RogueLens runs itself.</li>
          <li>The report&apos;s confidence is not calibrated, which is why it is shown in words.</li>
        </UL>
        <Note label="Source of truth" tone="accent">
          This page summarises the repository. When it and the code disagree, the code wins: <C>AGENTS.md</C> and <C>docs/architecture.md</C> in the
          repository are kept closest to it.
        </Note>
      </Section>
    </>
  );
}
