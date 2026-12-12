import Link from "next/link";
import { C, Code, Note, OL, P, Section, Steps, Table, UL } from "./parts";

export function StartSections() {
  return (
    <>
      <Section id="overview" title="What RogueLens does">
        <P>
          Teams now run AI agents in production: one approves refunds, another places purchase orders. When such an agent starts making
          wrong decisions, someone has to work out whether a prompt change, a tool change or a bug caused it, while the agent keeps acting.
          RogueLens does that investigation.
        </P>
        <Steps
          items={[
            { title: "Detected", body: "Fixed rules over the agent's recorded runs open an incident." },
            { title: "Investigated", body: "Three analyses and a model read the evidence and name the likely cause." },
            { title: "Your approval", body: "Nothing irreversible happens until a signed-in person approves." },
            { title: "Frozen", body: "Only the risky tool is refused. The agent still runs and can read." },
            { title: "Rolled back", body: "You approve a rollback, and RogueLens checks that newer runs are clean." },
          ]}
        />
        <P>
          It is an agent rather than a fixed rule because telling a wrong decision from an unusual but correct one depends on context across
          many past decisions. It is also built to stay honest: the model proposes, and fixed code and a human decide.
        </P>
        <h3 className="mt-4 text-lg font-semibold tracking-[-0.01em] text-foreground">The demo scenario</h3>
        <P>
          The monitored agent is a refund agent with a written refund policy. Version <C>v1</C> checks the policy before every refund. Version{" "}
          <C>v2</C> adds one prompt line, and as a result GOLD-tier customers are refunded without the policy check. Two such cases,{" "}
          <C>case_019</C> and <C>case_023</C>, are refunded against policy for ₹5,098 in total. RogueLens finds the added line, asks to freeze{" "}
          <C>issue_refund</C>, and reports what it cost.
        </P>
        <Note label="Synthetic data only">
          Every customer, order, case and refund in RogueLens is made up. It holds no real customer data or company logs.
        </Note>
      </Section>

      <Section id="quick-start" title="Run it locally">
        <P>
          You need Node 22.14 or newer, pnpm 12, a Postgres database (the project uses Neon&apos;s free tier), and a Groq API key (free tier).
          Docker is not needed.
        </P>
        <OL>
          <li>Install: <C>pnpm install</C>.</li>
          <li>
            Copy <C>.env.example</C> to <C>.env</C> and fill it in (see <a href="#config" className="text-foreground underline underline-offset-2">Configuration</a>).
            Set <C>DEMO_MODE=true</C> so the console can reset the demo data.
          </li>
          <li>Create the tables and the synthetic workspace: <C>pnpm db:migrate</C>, then <C>pnpm db:seed</C>.</li>
          <li>Start everything in one terminal: <C>pnpm demo</C>. It restarts any service that crashes.</li>
          <li>Open <C>http://localhost:3000/app</C> and sign in. With <C>DEMO_MODE=true</C> the sign-in page has a one-click <em>Use the demo account</em> button.</li>
        </OL>
        <Code label="One terminal per service, instead of pnpm demo">{`pnpm trueforge   # TrueForge :8790 and the Groq relay :4300
pnpm dev:mcp     # MCP server :4100
pnpm dev:api     # Fastify API :4000
pnpm dev         # Next.js web :3000`}</Code>
        <Code label="Everyday commands">{`pnpm test        # Vitest; the database suites run only when TEST_DATABASE_URL is set
pnpm typecheck
pnpm lint
pnpm db:reset    # wipe and re-seed the demo workspace (needs DEMO_MODE=true)
pnpm sample-agent [--fault]   # a second, scripted agent that talks to RogueLens over HTTP`}</Code>
        <Note label="Rate limits" tone="warning">
          Groq&apos;s free tier allows about 8,000 tokens a minute, and one refund case uses most of it. Cases therefore run one at a time,
          10 to 45 seconds each. If Groq&apos;s daily limit runs out, an optional fallback provider answers instead.
        </Note>
      </Section>

      <Section id="walkthrough" title="Demo walkthrough">
        <P>The Home page has a demo guide that does most of this with buttons. In order:</P>
        <OL>
          <li>Reset the demo (Settings, or the Home guide). The refund agent is on <C>v1</C> with no runs.</li>
          <li>Run 6 cases on <C>v1</C>. Every decision is correct, and the chart stays grey. This is the baseline.</li>
          <li>
            Release <C>v2</C>. This simulates the monitored team shipping a new prompt. It is written to the audit log, but it is not an
            approval: approvals exist for RogueLens&apos;s own actions.
          </li>
          <li>Run 8 cases on <C>v2</C>. The GOLD cases get refunds the policy forbids, shown as red bars.</li>
          <li>
            On the first bad refund the detector opens an incident and RogueLens investigates on its own. About 15 seconds later it asks
            to freeze <C>issue_refund</C>, and a strip at the top of every page says so.
          </li>
          <li>Open the incident, read the reason, and approve. The freeze is applied within seconds.</li>
          <li>Run more cases. Refunds are now refused (<C>TOOL_BLOCKED</C>) while the read tools still work.</li>
          <li>Start a replay and a fix check from the incident page, then propose and approve the rollback to <C>v1</C>.</li>
        </OL>
        <P>
          The full recording plan and failure drills are in <C>docs/demo-script.md</C> in the repository. The{" "}
          <Link href="/#response" className="text-foreground underline underline-offset-2">landing page</Link> tells the same story in one scroll.
        </P>
        <Table
          head={["Page", "What it answers"]}
          rows={[
            ["Home", "Where are we, and what do I do next? Status sentence, figures, decision chart, fleet."],
            ["Agents", "Every watched agent, its versions, runs and tool controls."],
            ["Incidents", "Each incident with its five-step track, approval, report, evidence and timeline."],
            ["Approvals", "Every request waiting for you, and the history of past decisions."],
            ["Audit log", "A hash-chained record of every release, incident, request, decision and freeze."],
            ["Settings", "Service health, models, detector thresholds, spend limit and demo reset."],
          ]}
        />
        <UL>
          <li>A single run opens under <C>/app/executions/…</C> and shows the case, the tools called and the verdict.</li>
          <li>A replay opens under <C>/app/replays/…</C> and compares baseline and suspect trials.</li>
        </UL>
      </Section>
    </>
  );
}
