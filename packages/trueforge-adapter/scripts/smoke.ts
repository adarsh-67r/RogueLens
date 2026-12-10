// Live check against a running TrueForge: health, then (with GROQ_API_KEY) one real turn.
// Raw stream is saved to .trueforge/smoke-events.jsonl for inspection.
import { appendFileSync, writeFileSync } from "node:fs";
import { config } from "dotenv";
import { configureGroqProvider, createTrueForgeAdapter } from "../src";

config({ path: new URL("../../../.env", import.meta.url), quiet: true });
const out = new URL("../../../.trueforge/smoke-events.jsonl", import.meta.url);
const MODEL_ID = process.env.GROQ_MODEL_ID ?? "openai/gpt-oss-20b";

const tf = createTrueForgeAdapter();
const health = await tf.healthCheck();
console.log("health", health);
if (!health.reachable) process.exit(1);

const key = process.env.GROQ_API_KEY?.startsWith("PASTE_") ? undefined : process.env.GROQ_API_KEY;
if (!key) {
  console.log("GROQ_API_KEY not set: skipping the live turn.");
  process.exit(0);
}

const [model] = await configureGroqProvider(key, [MODEL_ID]);
console.log("provider configured:", model);

const { sessionId } = await tf.createSession({
  agent: {
    spec: {
      instructions: "You are a smoke test. Reply with exactly one word.",
      model,
      modelParams: { temperature: 0 },
      config: { dynamicSubAgents: { enabled: false }, memory: { enabled: false } },
    },
  },
  metadata: { purpose: "roguelens-phase2-smoke" },
});
const { turnId } = await tf.startTurn({ sessionId, prompt: "Say: ready" });
console.log({ sessionId, turnId });

writeFileSync(out, "");
let final = "";
for await (const e of tf.streamTurn(sessionId, turnId)) {
  appendFileSync(out, JSON.stringify(e.raw) + "\n");
  if (e.eventType !== "model.message.delta") console.log(e.eventType, e.status ?? "");
  if (e.eventType === "model.message") final = String(e.raw.content);
  if (e.eventType === "turn.done") break;
}
const stored = await tf.readEvents(sessionId, turnId);
console.log("final message:", final);
console.log("persisted events:", stored.length, "types:", [...new Set(stored.map((e) => e.eventType))].join(", "));
