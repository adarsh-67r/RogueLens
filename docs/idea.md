# RogueLens: product source of truth

RogueLens is a reliability, investigation and incident response layer for autonomous AI agents. It is not an agent
runtime, a chatbot or a tracing dashboard. Condensed from `implementation 2.md` §1; that file holds the full roadmap.

## Problem
An agent in production starts making wrong decisions. Someone has to work out whether a prompt, model, tool, policy or
bug caused it, how much damage it did and how to stop it, while the agent keeps acting.

## What the product does
Observe → detect → collect evidence → investigate → test explanations by safe replay → get human approval → contain →
verify recovery → keep the record.

## Principles
- Evidence before explanation: a model may reason over evidence, never invent it.
- Enforcement is deterministic: approvals, controls and tenant isolation never depend on a model.
- Sensitive or irreversible actions need explicit, audited human approval.
- Replay and experiments cause no real side effects.
- Uncertainty is stated: facts, derived findings, hypotheses and unknowns stay separate.
- Monitored agents should not need any particular runtime.

## Not goals
Generic chatbot, agent builder, replacement runtime, observability-only dashboard, autonomous production changes,
custom model training before a labelled benchmark shows the need.

## Where it stands
Refunds are the demonstration domain, TrueForge is the only runtime connected, and other agents in the console are
recorded synthetic history. Generic ingestion and a second framework are future work. See
[`implementation-status.md`](implementation-status.md).
