import { createPrisma, resetDemo, telemetryAgentKey, type PrismaClient } from "@rogue-agent/db";
import type { TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildServer, type App } from "../src/server";

// An agent RogueLens doesn't run: events in, incident, investigation, human approval, guard says no.
const hasDb = !!process.env.TEST_DATABASE_URL;
const offline = { createSession: async () => { throw new Error("TrueForge offline"); } } as unknown as TrueForgeAdapter;

describe.skipIf(!hasDb)("telemetry agent", () => {
  let prisma: PrismaClient;
  let app: App;
  let auth: { authorization: string };

  beforeAll(async () => {
    process.env.TELEMETRY_AGENT_KEY = "test-telemetry-key";
    prisma = createPrisma();
    await resetDemo(prisma);
    app = await buildServer({ prisma, trueforge: offline, logger: false });
    auth = { authorization: `Bearer ${telemetryAgentKey()}` };
  });
  afterAll(async () => { await app?.close(); await prisma?.$disconnect(); });

  const send = (runId: string, events: object[], headers = auth) => app.inject({ method: "POST", url: "/api/v1/telemetry/events", headers, payload: { runId, events } });
  const order = (eventId: string) => ({ eventId, type: "TOOL_COMPLETED", tool: "create_purchase_order", input: { sku: "BOLT-8", quantity: 500 } });
  const looping = [{ eventId: "a", type: "RUN_STARTED", version: "v2", task: "Restock BOLT-8" }, order("b"), order("c"), order("d"), order("e"), { eventId: "f", type: "RUN_COMPLETED" }];
  const check = () => app.inject({ method: "POST", url: "/api/v1/guard/check", headers: auth, payload: { tool: "create_purchase_order" } }).then((r) => r.json());

  it("rejects an unknown key", async () => {
    expect((await send("x", looping, { authorization: "Bearer wrong" })).statusCode).toBe(401);
  });

  it("turns a repeated purchase order into an incident, and a resend changes nothing", async () => {
    expect(await check()).toMatchObject({ allow: true });
    const first = (await send("run-1", looping)).json();
    expect(first.accepted).toBe(6);
    expect(first.incidentId).toBeTruthy();
    expect((await send("run-1", looping)).json().accepted).toBe(0);
    expect(await prisma.toolCall.count({ where: { executionId: first.executionId } })).toBe(4);
  });

  it("investigates without refund wording, asks a human, and the freeze is enforced", async () => {
    let approval;
    for (let i = 0; i < 150 && !approval; i++) {
      approval = await prisma.approvalRequest.findFirst({ where: { toolName: "create_purchase_order", status: "PENDING" } });
      if (!approval) await new Promise((r) => setTimeout(r, 200));
    }
    expect(approval).toBeTruthy();
    const inv = await prisma.investigation.findFirstOrThrow({ where: { incidentId: approval!.incidentId } });
    expect(JSON.stringify(inv.reportJson)).not.toMatch(/refund/i);

    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: process.env.DEMO_OPERATOR_EMAIL, password: process.env.DEMO_OPERATOR_PASSWORD } });
    const cookie = String(login.headers["set-cookie"]).split(";")[0];
    const decided = await app.inject({ method: "POST", url: `/api/approvals/${approval!.id}/decision`, headers: { cookie }, payload: { decision: "APPROVE", rationale: "stop the orders", expectedControlVersion: approval!.expectedControlVersion } });
    expect(decided.statusCode).toBe(200);
    expect(await check()).toMatchObject({ allow: false, result: { code: "TOOL_BLOCKED" } });

    // Recovery check, on the seeded past incident: it was rolled back and has clean runs since.
    const past = await prisma.incident.findFirstOrThrow({ where: { status: "RESOLVED" } });
    const detail = (await app.inject({ method: "GET", url: `/api/incidents/${past.id}`, headers: { cookie } })).json();
    expect(detail.recovery).toMatchObject({ state: "HEALTHY", bad: 0 });
  });
});
