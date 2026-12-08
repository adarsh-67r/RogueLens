# Round 1 submission: deck and Agent Card

What the Round 1 (ideathon) submission for Code Relay 5.0, Agentic AI & Automation track, must contain.
The design itself is described in [`AGENTS.md`](../AGENTS.md); the deck and Agent Card must agree with it
and with each other.

**Deadline:** 12 December 2026, 11:59 PM IST, on Unstop. Late entries are not accepted.

## Tiers

| Tier | Required |
|---|---|
| Blueprint | Pitch deck (PDF) + Agent Card (PDF) |
| Prototype | Pitch deck (PDF) + Agent Card (PDF) + demo video (max 3 min, showing one live approval and the final report) + this GitHub repo |

Both tiers are judged on the same rubric. Only Prototype submissions can earn the +10 bonus.

## Pitch deck

PDF, **max 10 slides, max 10 MB**, on the official template.

**Template slides:**

1. **Title:** idea title, registered team name, domain, track.
2. **Problem statement:** the problem in a few sentences; who faces it and how often; why it matters
   (a number or example helps).
3. **Product idea:** the product in one line; main features; how a user uses it, step by step (a flow
   or diagram).
4. **How unique is it:** what already exists and where it falls short; what we do differently or better.
5. **Tech stack:** frontend, backend, database; AI/ML, APIs and other tools; where it is deployed.
6. **Team members.**

The template's final organiser-contact slide can be removed.

**Slides the track also requires:**

| Slide | What to show |
|---|---|
| Agent workflow | A step-by-step diagram from the trigger to the final report. |
| Architecture | Model → Tools/Skills → TrueForge layers → our interface. |
| TrueForge capability map | The 4+ capabilities used (Tool Approval compulsory), where each is used, and why the agent fails without it. |
| Failure drill | The 3 most likely ways the agent fails and what it does in each case. |
| Feasibility | What we build first, the risks, and the costs. |

All of these must fit within the 10-slide limit, so merge where it makes sense (for example, the
workflow diagram can sit on the product idea slide).

**Also declare** in the deck: model provider(s) and why (cost, speed, local or privacy); MCP servers
and custom Skills (`SKILL.md`); interface (TrueForge chat UI, TypeScript SDK, embeddable UI, or HTTP API).

## Agent Card

One page on the official template, saved as **`AgentCard_<TeamName>.pdf`**. Fill every field and keep it
short. Header: team name, college, team members (2 to 4).

| # | Field | What to write |
|---|---|---|
| 01 | Agent name and sub-track | Which sub-track we chose. |
| 02 | The job | One sentence: what real job the agent completes. |
| 03 | Trigger | What starts a run, and when. |
| 04 | Expected run length | How long one run takes and how many steps. |
| 05 | Model(s) and why | Provider and reason: cost, speed, privacy. |
| 06 | Tools and Skills used | MCP servers, APIs, custom Skills (at least 2 tools or data sources). |
| 07 | Agent design patterns (4+) | For each: where it is used and why the agent fails without it. Human Approval is compulsory. |
| 08 | Irreversible actions gated by Human Approval | Each action and the exact point where the agent pauses. |
| 09 | Sub-agents and their roles | What each does and what it hands back. |
| 10 | What Memory stores between runs | And how that changes the next run. |
| 11 | What the final report shows | A human should be able to act on it in under 2 minutes. |
| 12 | Top 3 failure modes | How it fails, what the agent does, and how a human finds out. |
| 13 | Data used | Synthetic, anonymized or open source. |
| 14 | Framework and interface | TrueForge or another framework; chat UI, SDK, API or dashboard. |

## Judging

| Criterion | Points |
|---|---|
| Agent design depth | 30 |
| Problem & agent fit | 20 |
| Safety & failure design | 20 |
| Architecture & feasibility | 15 |
| Report & UX | 10 |
| Clarity | 5 |
| Prototype bonus | +10 |

Not accepted unless they clearly meet the mandatory requirements: generic Q&A chatbots, "chat with
your PDF", plain RAG over notes, resume screeners, study buddies.
