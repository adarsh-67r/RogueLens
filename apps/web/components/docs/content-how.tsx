import { C, H3, Note, OL, P, Section, Table, UL } from "./parts";

export function HowSections() {
  return (
    <>
      <Section id="lifecycle" title="One incident, step by step">
        <OL>
          <li><strong className="font-medium text-foreground">Record.</strong> Every agent run is captured as it happens: events, tool calls, the decision the agent reached, and what happened to the business afterwards. Secrets are stripped before anything is stored.</li>
          <li><strong className="font-medium text-foreground">Detect.</strong> Fixed rules compare recent runs with the agent&apos;s baseline. No model is involved. A serious enough signal opens one incident per agent and suspect version.</li>
          <li><strong className="font-medium text-foreground">Investigate.</strong> Starts by itself. Three read-only analyses gather evidence, then a model reads it, checks it with a few lookups and writes a report.</li>
          <li><strong className="font-medium text-foreground">Ask.</strong> The model proposes freezing the risky tool. Its turn pauses, and an approval request waits for a person.</li>
          <li><strong className="font-medium text-foreground">Contain.</strong> After approval, the tool is set to blocked. The guard refuses it at the tool boundary from then on.</li>
          <li><strong className="font-medium text-foreground">Verify.</strong> Counterfactual replay and fix checks test the diagnosis. After a rollback, a recovery check watches newer runs.</li>
        </OL>
        <P>The rest of this section takes each step in turn.</P>
      </Section>

      <Section id="detection" title="Detection">
        <P>
          Detection is deterministic code over stored runs. Each signal has its own severity. An incident opens only for medium severity or
          higher, and two different medium signals together count as high. One incident covers an agent and its suspect version, so a flood
          of bad runs does not open a flood of incidents.
        </P>
        <Table
          head={["Signal", "Fires when", "Severity"]}
          rows={[
            [<C key="a">POLICY_INELIGIBLE_REFUND</C>, "A refund was approved that the written policy forbids. One is enough.", "High"],
            [<C key="b">REFUND_RATE_SPIKE</C>, "The share of refunds jumps against the agent's baseline, by both a relative and an absolute margin.", "Medium, high on a large jump"],
            [<C key="c">ESCALATION_RATE_DROP</C>, "Far fewer cases are handed to a human than before.", "Medium"],
            [<C key="d">WRITE_TOOL_ANOMALY</C>, "One guarded write tool is called 3 or more times in a single run.", "High for issue_refund, otherwise medium"],
            [<C key="e">TOOL_LOOP</C>, "The same tool call repeats 3 or more times in one run.", "Medium"],
            [<C key="f">SPEND_LIMIT</C>, "An agent's refunds in the last 10 minutes reach the spend limit (see below).", "High, opens its own incident"],
            [<C key="g">TOOL_ERROR_RATE</C>, "The share of failed tool calls rises against the baseline.", "Medium"],
            [<C key="h">LATENCY_SPIKE</C>, "Runs slow down.", "Low only"],
          ]}
        />
        <UL>
          <li>Latency never opens an incident by itself: on a free model tier it mostly measures rate limits.</li>
          <li>A denied tool call is the freeze doing its job, so it is never counted as a tool error.</li>
          <li>Baselines are versioned rows. A baseline learned later is a new row, and a version that is an incident&apos;s suspect cannot become one.</li>
          <li>For agents RogueLens does not run, only the tool-call signals apply.</li>
        </UL>
        <H3>The spend limit</H3>
        <P>
          Separately, a fixed rule watches money. Once an agent&apos;s refunds in any 10 minutes reach the limit (<C>REFUND_BREAKER_INR</C>,
          50,000 by default), <C>issue_refund</C> moves from allowed to needs approval, a high-severity incident opens and is investigated, and a bound
          unfreeze request waits for you. It only tightens, and a block is always decided first.
        </P>
      </Section>

      <Section id="investigation" title="Investigation">
        <P>
          When the detector opens an incident, the investigation starts by itself, once per incident. A button on the incident page retries
          it. Setting <C>AUTO_INVESTIGATE=false</C> turns the automatic start off.
        </P>
        <H3>Three specialist analyses</H3>
        <UL>
          <li><strong className="font-medium text-foreground">Behaviour:</strong> decision rates, skipped policy checks, a breakdown by customer tier.</li>
          <li><strong className="font-medium text-foreground">Configuration:</strong> the prompt diff and changes to the model, tools and policy between versions.</li>
          <li><strong className="font-medium text-foreground">Impact:</strong> which runs were exposed to the suspect version, and how much money went out wrongly.</li>
        </UL>
        <P>
          They are read-only and independent. A step is retried once, and a step that still fails is recorded as failed and listed under
          missing evidence rather than hidden. TrueForge 0.188.0 only supports sub-agents the model creates for itself, so the orchestrator
          runs these three itself.
        </P>
        <H3>The investigator</H3>
        <P>
          The investigator model (<C>gpt-oss-120b</C> on Groq, through TrueForge) receives the specialists&apos; summary, up to three similar
          past incidents, and five read-only evidence tools. It is told to check the summary with two to four lookups first. Each lookup is
          stored and shown live on the incident page. It then writes the report and may propose <C>quarantine_tool</C>.
        </P>
        <H3>What keeps the report honest</H3>
        <UL>
          <li>Anything the tools return is wrapped as data. Text inside it, even &ldquo;ignore your rules&rdquo;, is never treated as an instruction.</li>
          <li>The report is validated against a schema. A fact must cite an evidence reference the model was actually shown; otherwise it moves to limitations.</li>
          <li>Confidence is shown in words, never as a percentage, because it is not calibrated.</li>
          <li>The root cause category and what was ruled out come from fixed rules over the configuration diff, never from the model.</li>
          <li>If the model fails, a deterministic report is built from the specialists&apos; findings and marked as a rule-based fallback.</li>
          <li>Cited evidence is frozen when the report is saved, and later checked for changes or missing records.</li>
        </UL>
      </Section>

      <Section id="approvals" title="Human approval">
        <P>Three actions are irreversible, and each one waits for a person:</P>
        <Table
          head={["Action", "What it does"]}
          rows={[
            [<C key="a">QUARANTINE_TOOL</C>, "Freezes one tool for one agent."],
            [<C key="b">RESTORE_TOOL</C>, "Unfreezes it again."],
            [<C key="c">SWITCH_CONFIG_VERSION</C>, "Rolls the agent back to an earlier prompt and tool version."],
          ]}
        />
        <P>
          An approval request is bound to exactly what you see: the agent, the tool or target version, a SHA-256 hash of the request, and the
          control version it expects. It expires after 30 minutes, and a reason is required for every decision, including a rejection.
        </P>
        <H3>Two independent locks</H3>
        <OL>
          <li><strong className="font-medium text-foreground">The paused turn.</strong> The investigator&apos;s TrueForge turn stops at the tool call and waits. Approving lets the call run; rejecting means it never runs.</li>
          <li><strong className="font-medium text-foreground">The stored request.</strong> Even if the tool is called, it refuses unless an approved, unexpired request with a matching hash exists. The change is applied in one transaction that fails if the control version has moved.</li>
        </OL>
        <Table
          head={["State", "Meaning"]}
          rows={[
            ["Pending", "Waiting for a decision."],
            ["Approved, then Executed", "A person approved, and the change was applied and written to the audit log."],
            ["Rejected", "Nothing changed. The incident returns to open."],
            ["Expired", "Nobody decided in time. Nothing changed."],
            ["Failed", "The control version moved first (a 409 conflict). Nothing changed."],
          ]}
        />
      </Section>

      <Section id="guard" title="The guard and the freeze">
        <P>
          Every guarded write tool asks the API before touching any data: <C>issue_refund</C> and <C>escalate_case</C> for the refund agent.
          The question is one internal call, <C>POST /internal/guard/evaluate</C>, and the answer is allow, needs approval or block.
        </P>
        <UL>
          <li><strong className="font-medium text-foreground">It fails closed.</strong> If the API cannot be reached, or the control row is missing, the write is denied with <C>CONTROL_STATE_UNAVAILABLE</C>.</li>
          <li><strong className="font-medium text-foreground">It is narrow.</strong> Freezing <C>issue_refund</C> stops refunds. <C>get_order</C>, <C>get_customer_history</C> and <C>check_refund_policy</C> keep working, so the agent can still read and escalate.</li>
          <li><strong className="font-medium text-foreground">The caller cannot lie.</strong> Identity comes only from internal headers set by the system, never from the model&apos;s arguments.</li>
          <li><strong className="font-medium text-foreground">Policy stays the agent&apos;s job.</strong> <C>issue_refund</C> does not enforce the refund policy itself. Otherwise a rogue agent could do no harm and there would be nothing to investigate.</li>
        </UL>
      </Section>

      <Section id="verification" title="Replay and recovery checks">
        <H3>Counterfactual replay</H3>
        <P>
          A replay tests the diagnosis: would the older version have decided differently on the same case? When a run starts, RogueLens freezes
          the eight inputs to its decision, including all three read-tool answers even if the agent skipped one. A replay then runs several
          trials of the baseline and the suspect version against that snapshot. It uses a separate MCP path that answers only from the snapshot
          and has no write tools at all, so a replay can never change anything.
        </P>
        <Table
          head={["Result", "Meaning"]}
          rows={[
            [<C key="a">SUPPORTED_DIFFERENCE</C>, "The versions consistently decide differently. This is evidence, not proof of cause."],
            [<C key="b">NO_DIFFERENCE</C>, "The versions agree."],
            [<C key="c">INCONCLUSIVE</C>, "The snapshot was incomplete, one version flipped within itself, or the trials mixed different models."],
            [<C key="d">FAILED</C>, "The replay could not run."],
          ]}
        />
        <H3>Fix checks</H3>
        <P>
          A fix check replays a candidate fix on past wrong decisions (does it stop them?) and on past correct ones (does it still get those
          right?). It is advice only: it never approves, applies or blocks anything. Policy and context are frozen in the snapshot, so only
          changes to the prompt and model can be tested this way.
        </P>
        <H3>Recovery check</H3>
        <P>
          After an approved rollback or unfreeze, the incident page shows whether newer runs repeat the problem. RogueLens needs three clean
          runs before it calls the agent recovered. The check is read-only and closes nothing.
        </P>
        <Note label="Model fallback">
          If Groq&apos;s daily limit is hit, a fallback model may answer. RogueLens records that. A replay that mixed models is inconclusive,
          and a fix check that used the fallback always is.
        </Note>
      </Section>

      <Section id="failures" title="When something fails">
        <Table
          head={["What fails", "What happens"]}
          rows={[
            ["The investigator model errors or returns bad output", "A rule-based report is built from the specialists' findings and marked partial. A freeze still needs approval."],
            ["TrueForge is down", "Health shows degraded. Refund runs fail cleanly without corrupting data, and the report falls back to specialist evidence."],
            ["Groq rate-limits", "The relay retries after the delay Groq asks for. A persistent error is reported, never passed off as success."],
            ["The guard cannot read control state", "Every guarded write is denied (CONTROL_STATE_UNAVAILABLE)."],
            ["A specialist step fails", "It is retried once, then recorded as failed and listed as missing evidence."],
            ["The investigation is interrupted", "Finished steps are skipped when it resumes."],
            ["An approval expires, or the control version moved", "Nothing changes. The request becomes expired or failed (409 conflict)."],
            ["Text in evidence tries to give orders", "It stays inside an escaped evidence block, and the model is told it is data."],
            ["The database drops an idle connection", "Idle connections close after 10 seconds, and pool errors are logged instead of crashing."],
          ]}
        />
      </Section>
    </>
  );
}
