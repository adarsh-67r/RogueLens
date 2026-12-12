import Link from "next/link";
import { C, Note, P, Section, UL } from "@/components/docs/parts";

const strong = "font-medium text-foreground";
const link = "text-foreground underline underline-offset-2";

export function SecurityContent() {
  return (
    <>
      <Section id="approval" title="A person approves every irreversible action">
        <P>
          Freezing a tool, unfreezing it and rolling back a release are the three actions RogueLens cannot take back. None of them runs on the
          model&apos;s say-so. Two locks guard each one, and they are independent:
        </P>
        <UL>
          <li><span className={strong}>The paused turn.</span> The investigator&apos;s run stops at the tool call and waits. Rejecting means the call never runs.</li>
          <li><span className={strong}>The stored request.</span> The tool itself refuses unless an approved, unexpired request exists whose SHA-256 hash matches the action. It applies in one transaction that fails if the control version has moved.</li>
        </UL>
        <P>
          A request expires after 30 minutes, and a reason is required for every decision. See{" "}
          <Link href="/docs#approvals" className={link}>human approval</Link> for the full lifecycle.
        </P>
      </Section>

      <Section id="guard" title="The freeze is enforced outside the model">
        <P>
          Guarded write tools ask the API before touching any data. If the API cannot be reached, or the control row is missing, the write is
          denied (<C>CONTROL_STATE_UNAVAILABLE</C>). It fails closed, never open. A frozen tool answers <C>TOOL_BLOCKED</C> whatever the
          agent was told. Who is calling comes only from headers the system sets, never from arguments the model writes.
        </P>
        <P>
          <Link href="/docs#guard" className={link}>How the guard works</Link>.
        </P>
      </Section>

      <Section id="untrusted" title="Evidence is treated as untrusted">
        <UL>
          <li>Text the investigator reads from runs and tools is wrapped as data. Instructions hidden inside it, such as &ldquo;ignore your rules&rdquo;, are never followed.</li>
          <li>Secrets are redacted before events and tool calls are stored.</li>
          <li>The report is checked against a schema. A claim must cite evidence the model was actually shown, or it moves to limitations.</li>
          <li>The root cause category is set by fixed rules over the configuration diff, not by the model.</li>
        </UL>
      </Section>

      <Section id="record" title="History cannot be quietly rewritten">
        <UL>
          <li>Config versions, policies and decisions are immutable. Execution events and evidence records are append-only.</li>
          <li>The audit log is a hash chain: each event stores the hash of the one before it, so a removed or edited event breaks the chain.</li>
          <li>Cited evidence is frozen when a report is saved, and later checked for change or loss.</li>
          <li>Replay runs against a frozen snapshot on a path with no write tools registered, so it cannot change anything.</li>
        </UL>
      </Section>

      <Section id="identity" title="Sign-in and keys">
        <UL>
          <li>Passwords are hashed with scrypt. Sessions use an HttpOnly cookie, and only a hash of the session token is stored.</li>
          <li>The browser only talks to the web app, which forwards <C>/api/*</C>, so the cookie stays first-party.</li>
          <li>Agents that report from outside use a per-agent key. Only its hash is stored, and the key decides which agent is speaking, not the request body.</li>
          <li>Every fixture, customer and order is synthetic. RogueLens holds no real customer data.</li>
        </UL>
      </Section>

      <Section id="limits" title="Known limits">
        <P>These are real gaps. A hackathon build should say so.</P>
        <UL>
          <li><span className={strong}>The demo account is public.</span> While <C>DEMO_MODE=true</C>, anyone can sign in as the seeded operator without a password. That setting exists so judges can open the console. Turn it off for anything that is not synthetic.</li>
          <li><span className={strong}>No login rate limiting.</span> The sign-in route does not throttle repeated attempts.</li>
          <li><span className={strong}>One workspace, one role.</span> Roles exist in the schema but are not enforced. There is no multi-tenant isolation.</li>
          <li><span className={strong}>No hardened web headers.</span> A content security policy and similar headers are not set yet.</li>
          <li><span className={strong}>A fallback model may answer.</span> When Groq&apos;s daily limit runs out, a second provider can respond. RogueLens records when it does, and treats those results as inconclusive.</li>
        </UL>
        <Note label="Found a problem?" tone="accent">
          Open an issue on the project&apos;s GitHub repository, linked in the footer.
        </Note>
      </Section>
    </>
  );
}
