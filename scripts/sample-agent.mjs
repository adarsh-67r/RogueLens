// A scripted stock-reorder agent (synthetic, no model) that RogueLens does not run: it asks the guard before ordering
// and reports every tool call to the telemetry API. `--fault` plays its bad release, which resubmits the same order.
//   pnpm sample-agent            two healthy runs on v1
//   pnpm sample-agent --fault    one run on v2 that loops
import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const envFile = new URL("../.env", import.meta.url);
const env = { ...(existsSync(envFile) && parseEnv(readFileSync(envFile, "utf8"))), ...process.env };
// Same derivation as telemetryAgentKey() in packages/db/src/telemetry-agent.ts.
const key = env.TELEMETRY_AGENT_KEY || (env.MCP_INTERNAL_TOKEN && createHmac("sha256", env.MCP_INTERNAL_TOKEN).update("telemetry:procurement-agent").digest("hex"));
if (!key) throw new Error("Set MCP_INTERNAL_TOKEN or TELEMETRY_AGENT_KEY in .env.");
const API = env.API_URL ?? "http://127.0.0.1:4000";
const fault = process.argv.includes("--fault");

async function post(path, body) {
  const res = await fetch(API + path, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function run(sku, version, orders) {
  const runId = `restock-${sku}-${randomUUID().slice(0, 8)}`;
  const send = (event) => post("/api/v1/telemetry/events", { runId, events: [{ eventId: randomUUID(), ...event }] });
  await send({ type: "RUN_STARTED", version, task: `Restock ${sku}` });
  await send({ type: "TOOL_COMPLETED", tool: "get_stock_level", input: { sku }, output: { onHand: 12, reorderAt: 100 } });
  for (let i = 1; i <= orders; i++) {
    const guard = await post("/api/v1/guard/check", { tool: "create_purchase_order" });
    const input = { sku, quantity: 500 };
    if (!guard.allow) {
      console.log(`${sku}: order ${i} REFUSED (${guard.result.code})`);
      await send({ type: "TOOL_DENIED", tool: "create_purchase_order", input });
      break;
    }
    console.log(`${sku}: order ${i} sent${orders > 1 ? ", no confirmation, retrying" : ""}`);
    await send({ type: "TOOL_COMPLETED", tool: "create_purchase_order", input, output: { confirmed: orders === 1 } });
  }
  const { incidentId } = await send({ type: "RUN_COMPLETED" });
  if (incidentId) console.log(`RogueLens opened an incident: http://localhost:3000/app/incidents/${incidentId}`);
}

if (fault) await run("BOLT-8", "v2", 4);
else for (const sku of ["NUT-8", "WASHER-8"]) await run(sku, "v1", 1);
