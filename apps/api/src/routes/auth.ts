import { randomBytes } from "node:crypto";
import { sha256, verifyPassword } from "@rogue-agent/db";
import { AppError, LoginBody, MeResponse } from "@rogue-agent/shared";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { requireAuth, SESSION_COOKIE } from "../plugins/require-auth";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
// Compared against when the email is unknown, so timing doesn't reveal which emails exist.
const DUMMY_HASH = `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;

export async function authRoutes(instance: FastifyInstance) {
  const app = instance.withTypeProvider<ZodTypeProvider>();

  app.post("/api/auth/login", { schema: { body: LoginBody, response: { 200: MeResponse } } }, async (req, reply) => {
    const { email, password } = req.body;
    const operator = await app.prisma.operator.findFirst({
      where: { email, isActive: true, workspace: { isDemo: true } },
    });
    const ok = await verifyPassword(password, operator?.passwordHash ?? DUMMY_HASH);
    if (!operator || !ok) throw new AppError("AUTHENTICATION_REQUIRED", "Email or password is incorrect.");
    return startSession(operator, reply);
  });

  // Judges open the deployed demo without the password: only while DEMO_MODE=true (synthetic data), and only
  // as the seeded demo operator. Off by default, so a real deployment never signs anyone in without a password.
  const demoEnabled = () => process.env.DEMO_MODE === "true" && !!process.env.DEMO_OPERATOR_EMAIL;
  app.get("/api/auth/demo", async () => ({ enabled: demoEnabled() }));
  app.post("/api/auth/demo", { schema: { response: { 200: MeResponse } } }, async (_req, reply) => {
    if (!demoEnabled()) throw new AppError("AUTHORIZATION_DENIED", "The demo account is turned off.");
    const operator = await app.prisma.operator.findFirst({
      where: { email: process.env.DEMO_OPERATOR_EMAIL, isActive: true, workspace: { isDemo: true } },
    });
    if (!operator) throw new AppError("AUTHENTICATION_REQUIRED", "The demo account is not seeded. Run pnpm db:seed.");
    return startSession(operator, reply);
  });

  async function startSession(
    operator: { id: string; workspaceId: string; email: string; displayName: string; role: "ADMIN" | "OPERATOR" },
    reply: FastifyReply,
  ) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await app.prisma.operatorSession.create({
      data: { operatorId: operator.id, workspaceId: operator.workspaceId, tokenHash: sha256(token), expiresAt },
    });
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
    const { id, workspaceId, displayName, role } = operator;
    return { operator: { id, workspaceId, email: operator.email, displayName, role } };
  }

  app.post("/api/auth/logout", { preHandler: requireAuth }, async (req, reply) => {
    await app.prisma.operatorSession.update({ where: { id: req.sessionId }, data: { revokedAt: new Date() } });
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.status(204).send();
  });

  app.get("/api/auth/me", { preHandler: requireAuth, schema: { response: { 200: MeResponse } } }, async (req) => ({
    operator: req.operator!,
  }));
}
