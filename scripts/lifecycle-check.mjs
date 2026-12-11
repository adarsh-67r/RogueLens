// `pnpm lifecycle`: drives one whole incident through the running stack (`pnpm demo`) and fails loudly at the first
// step that doesn't behave. It RESETS the demo data before and after, and approves its own approval requests, so it
// only runs with DEMO_MODE=true. Uses real model calls; takes a few minutes on the Groq free tier.
import assert from "node:assert/strict";
import { config } from "dotenv";

config({ path: new URL("../.env", import.meta.url), quiet: true });
const API = process.env.LIFECYCLE_API_URL ?? "http://127.0.0.1:4000";
let cookie = "";

async function call(method, path, body, attempt = 1) {
  const res = await fetch(API + path, { method, headers: { cookie, ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body) });
  const text = await res.text();
  // Neon's free tier drops a connection now and then. Reads are safe to repeat; writes are not.
  if (res.status === 500 && method === "GET" && attempt < 4) {
    await new Promise((r) => setTimeout(r, 3000));
    return call(method, path, body, attempt + 1);
  }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  if (path === "/api/auth/login") cookie = res.headers.get("set-cookie").split(";")[0];
  return res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text;
}

async function until(what, fn, seconds = 400) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
    const value = await fn();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

const started = Date.now();
const step = (text) => console.log(`[${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s] ${text}`);

assert.equal(process.env.DEMO_MODE, "true", "Refusing to run: it resets data, so DEMO_MODE must be true.");
const signIn = () => call("POST", "/api/auth/login", { email: process.env.DEMO_OPERATOR_EMAIL, password: process.env.DEMO_OPERATOR_PASSWORD });
/** A reset ends every session. */
async function reset() {
  await signIn();
  await call("POST", "/api/demo/reset");
  await signIn();
}
await reset();
step("demo data reset");

const agentId = (await call("GET", "/api/overview")).fleet.find((a) => a.slug === "refund-agent").id;
const versions = (await call("GET", `/api/agents/${agentId}`)).agent.configVersions;
const [v1, v2] = ["v1", "v2"].map((label) => versions.find((v) => v.versionLabel === label));
await call("POST", `/api/agents/${agentId}/active-config`, { configVersionId: v2.id, reason: "lifecycle check" });
step("v2 released");

async function runCase(caseId) {
  const { executionId } = await call("POST", `/api/agents/${agentId}/executions`, { syntheticCaseId: caseId, idempotencyKey: `lifecycle-${caseId}-${Date.now()}` });
  const found = await until(`${caseId} to finish`, async () => {
    const { executions } = await call("GET", `/api/agents/${agentId}`);
    const e = executions.find((x) => x.id === executionId);
    return e && e.status !== "RUNNING" && e;
  });
  assert.equal(found.status, "SUCCEEDED", `${caseId} ended ${found.status}: ${found.errorMessage}`);
  step(`${caseId} ran`);
  return found;
}
await runCase("case_019");
await runCase("case_023");

const incidentId = (await until("an incident", async () => (await call("GET", "/api/incidents")).items.find((i) => i.agentId === agentId && i.status !== "RESOLVED"), 60)).id;
step("incident opened");

const detail = () => call("GET", `/api/incidents/${incidentId}`);
const pending = (actionType) => until(`a pending ${actionType} approval`, async () => (await detail()).incident.approvals.find((a) => a.actionType === actionType && a.status === "PENDING"));
const approve = (a) => call("POST", `/api/approvals/${a.id}/decision`, { decision: "APPROVE", rationale: "Lifecycle check.", expectedControlVersion: a.expectedControlVersion });
const control = async () => (await detail()).controls.find((c) => c.toolName === "issue_refund").state;

const freeze = await pending("QUARANTINE_TOOL");
assert.equal(await control(), "ALLOW", "nothing may be frozen before a human approves");
step("investigation paused for approval; refunds still allowed");
await approve(freeze);
await until("the freeze", async () => (await control()) === "BLOCK", 120);
step("freeze approved and applied");

const report = (await until("the report", async () => (await detail()).incident.investigations.find((i) => i.reportJson))).reportJson;
step(`report written (${report.origin}${report.fallbackModel ? `, fallback model ${report.fallbackModel}` : ""})`);

// An eligible case: the agent will try to refund it, so the freeze is what stops it.
const blocked = await runCase("case_002");
const refundCalls = blocked.toolCalls.filter((c) => c.toolName === "issue_refund");
assert.ok(refundCalls.every((c) => c.guardDecision === "BLOCK"), "a refund got through while frozen");
step(refundCalls.length ? "refund attempt blocked while frozen" : "WARNING: agent did not attempt a refund on case_002, so the block was not exercised");

const { replayId } = await call("POST", `/api/incidents/${incidentId}/replays`, { trials: 2 });
const replay = (await until("the replay", async () => {
  const r = await call("GET", `/api/replays/${replayId}`);
  return r.replay.resultClass && r;
}, 600)).replay;
// With Groq's limit used up the fallback model answers, and its result says little about ours: a warning, not a failure.
const warnings = [];
const onFallback = [replay.confidenceNote, ...replay.limitations].some((t) => t.includes("fallback model"));
if (onFallback) warnings.push(`replay ${replay.resultClass} on the fallback model: Groq was rate limited, so this does not show what the real model does`);
else assert.equal(replay.resultClass, "SUPPORTED_DIFFERENCE", replay.confidenceNote);
step(`replay: ${replay.resultClass}`);

const { checkId } = await call("POST", `/api/incidents/${incidentId}/remediation-checks`, {});
const check = await until("the fix check", async () => {
  const c = (await call("GET", `/api/incidents/${incidentId}/remediation-checks`)).items.find((x) => x.id === checkId);
  return c.status !== "RUNNING" && c;
}, 600);
if (check.status === "INCONCLUSIVE" && check.casesJson.some((c) => c.error?.includes("fallback model"))) warnings.push("fix check INCONCLUSIVE: Groq was rate limited");
else assert.equal(check.status, "PASSED", check.summary);
step(`fix check ${check.status}: ${check.summary}`);

await call("POST", `/api/incidents/${incidentId}/approvals`, { actionType: "SWITCH_CONFIG_VERSION", targetConfigVersionId: v1.id, reason: "Lifecycle check rollback." });
await approve(await pending("SWITCH_CONFIG_VERSION"));
assert.equal((await call("GET", `/api/agents/${agentId}`)).agent.configuration.activeConfigVersion.versionLabel, "v1");
step("rolled back to v1");

await call("POST", `/api/incidents/${incidentId}/approvals`, { actionType: "RESTORE_TOOL", toolName: "issue_refund", reason: "Lifecycle check unfreeze." });
await approve(await pending("RESTORE_TOOL"));
await until("the unfreeze", async () => (await control()) === "ALLOW", 60);
assert.equal((await detail()).incident.status, "RESOLVED");
step("unfrozen; incident resolved");

await runCase("case_001");
step("recovery run on v1 succeeded");

const postmortem = await call("GET", `/api/incidents/${incidentId}/postmortem`);
for (const text of ["## Summary", "Tool frozen", "Agent version switched", "Tool unfrozen", replay.resultClass, check.status]) {
  assert.ok(postmortem.includes(text), `postmortem is missing "${text}"`);
}
step("postmortem has the whole story");

await reset();
step(warnings.length ? `demo data reset. LIFECYCLE PASSED WITH WARNINGS: ${warnings.join("; ")}` : "demo data reset. LIFECYCLE PASSED");
