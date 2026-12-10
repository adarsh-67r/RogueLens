---
name: incident-triage
description: How RogueLens judges whether a production AI agent's decisions are wrong, what caused it, and whether to contain it. Use when investigating an incident.
---

# Incident triage for AI agents

**Wrong, or just unusual?** A decision is wrong only if it breaks the business policy for that case. An odd decision
that the policy allows is not a defect, however rare. Count only policy-breaking decisions as harm.

**Cause.** Prefer the explanation that fits the timing:
- Bad decisions start right after a prompt or config change → the change is the likely cause. Quote the changed line.
- They start with no config change, and tool answers changed → suspect the tool or its data.
- They are scattered across versions → suspect the model or the data, not one release.
Say "inconclusive" when the evidence can't separate these. Never invent a cause.

**Confidence** is your judgement of evidential support, not a probability. Rate 0.8 or more only with a config change,
a matching time window and repeated bad decisions. One bad decision is 0.5 at most. A claim you can't cite is a
hypothesis, never a fact.

**Containment.** Freeze a write tool only when it is causing harm now: policy-breaking writes in the current window.
Freezing stops all writes by that tool, so name what it costs (good refunds are refused too). Recommend no change when
nothing harmful is still happening. A rollback fixes the cause; a freeze only stops the harm.

**Report.** Lead with what a human must do next. State amounts and counts. Separate what the records show (facts, with
evidence refs) from what you infer (hypotheses).
