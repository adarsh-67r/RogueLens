// Synthetic incident used by the scroll investigation. No real customer data.
export type TraceTone = "info" | "ok" | "bad" | "warn" | "cause";

export type TraceLine = {
  stage: number;
  time: string;
  tag: string;
  text: string;
  tone: TraceTone;
};

export const stages = [
  {
    title: "Read the decisions",
    body: "Pulls the suspect agent's recent decisions with the inputs, tool calls and outcomes behind each one.",
  },
  {
    title: "Match them to changes",
    body: "Lines up where decisions went wrong with prompt edits, tool changes and deploys in the same window.",
  },
  {
    title: "Name the likely cause",
    body: "Replays the bad cases on the previous config in a sandbox. If evidence is missing, it says so.",
  },
  {
    title: "Freeze, with your approval",
    body: "Proposes freezing the agent's write tools, then waits. Nothing changes until a person approves.",
  },
  {
    title: "Hand over the report",
    body: "Cause, evidence, affected orders and the suggested fix, readable in under two minutes.",
  },
];

export const traceLines: TraceLine[] = [
  { stage: 0, time: "09:41:02", tag: "read", text: "refund-agent history, 1,284 decisions in the last 72h", tone: "info" },
  { stage: 0, time: "09:41:03", tag: "dec_8f21", text: "refund $42.00 on ord_4471, within policy", tone: "ok" },
  { stage: 1, time: "09:41:03", tag: "dec_8f3c", text: "refund $318.00 on ord_4472, item never returned", tone: "bad" },
  { stage: 1, time: "09:41:04", tag: "dec_8f57", text: "refund $1,140.00 on ord_4490, outside 30-day window", tone: "bad" },
  { stage: 1, time: "09:41:04", tag: "pattern", text: "37 of 212 refunds since 08:12 break policy, up from 0.4%", tone: "warn" },
  { stage: 1, time: "09:41:05", tag: "changes", text: "prompt cfg_v2 deployed 08:11; refund tool unchanged", tone: "info" },
  { stage: 2, time: "09:41:06", tag: "replay", text: "34 of 37 bad refunds come out correct on cfg_v1", tone: "info" },
  { stage: 2, time: "09:41:06", tag: "cause", text: "cfg_v2 dropped the return-receipt rule. Confidence: high", tone: "cause" },
];

export const freezeScope = "demo:refund-agent:issue_refund";
