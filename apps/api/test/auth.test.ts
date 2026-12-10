import { createPrisma, resetDemo, type PrismaClient } from "@rogue-agent/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TrueForgeAdapter } from "@rogue-agent/trueforge-adapter";
import { buildServer, type App } from "../src/server";

const trueforgeDown = { healthCheck: async () => ({ reachable: false, latencyMs: 1 }) } as unknown as TrueForgeAdapter;

const hasDb = !!process.env.TEST_DATABASE_URL;

describe.skipIf(!hasDb)("auth routes", () => {
  let prisma: PrismaClient;
  let app: App;
  const creds = { email: process.env.DEMO_OPERATOR_EMAIL!, password: process.env.DEMO_OPERATOR_PASSWORD! };

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDemo(prisma);
    app = await buildServer({ prisma, trueforge: trueforgeDown, logger: false });
  });
  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  const cookieOf = (res: { cookies: { name: string; value: string }[] }) =>
    res.cookies.find((c) => c.name === "rl_session")?.value;

  it("health reports the database and a down TrueForge as degraded, not failed", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "degraded", db: "ok", trueforge: { status: "down", latencyMs: 1 } });
  });

  it("rejects a wrong password with the standard envelope", async () => {
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { ...creds, password: "wrong" } });
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    expect(res.json().error.correlationId).toMatch(/^cor_/);
  });

  it("rejects malformed bodies with VALIDATION_ERROR", async () => {
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "not-an-email" } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 401 from /me without a session", async () => {
    const res = await app.inject({ method: "GET", url: "/api/auth/me" });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("AUTHENTICATION_REQUIRED");
  });

  it("logs in, reads /me, logs out, and the old cookie stops working", async () => {
    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: creds });
    expect(login.statusCode).toBe(200);
    const token = cookieOf(login);
    expect(token).toBeTruthy();
    const set = String(login.headers["set-cookie"]);
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/SameSite=Lax/i);

    const me = await app.inject({ method: "GET", url: "/api/auth/me", cookies: { rl_session: token! } });
    expect(me.statusCode).toBe(200);
    expect(me.json().operator.email).toBe(creds.email);
    expect(JSON.stringify(me.json())).not.toMatch(/passwordHash/);

    const out = await app.inject({ method: "POST", url: "/api/auth/logout", cookies: { rl_session: token! } });
    expect(out.statusCode).toBe(204);
    const after = await app.inject({ method: "GET", url: "/api/auth/me", cookies: { rl_session: token! } });
    expect(after.statusCode).toBe(401);
  });

  it("stores only a hash of the session token", async () => {
    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: creds });
    const token = cookieOf(login)!;
    expect(await prisma.operatorSession.count({ where: { tokenHash: token } })).toBe(0);
  });
});
