import { AppError, type OperatorView } from "@rogue-agent/shared";
import { sha256 } from "@rogue-agent/db";
import type { FastifyRequest } from "fastify";

export const SESSION_COOKIE = "rl_session";

declare module "fastify" {
  interface FastifyRequest {
    operator?: OperatorView;
    sessionId?: string;
  }
}

/** preHandler: attaches the operator for a live session, else 401 AUTHENTICATION_REQUIRED. */
export async function requireAuth(req: FastifyRequest) {
  const token = req.cookies[SESSION_COOKIE];
  const session = token
    ? await req.server.prisma.operatorSession.findUnique({
        where: { tokenHash: sha256(token) },
        include: { operator: true },
      })
    : null;
  if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.operator.isActive) {
    throw new AppError("AUTHENTICATION_REQUIRED", "Sign in to continue.");
  }
  const { id, workspaceId, email, displayName, role } = session.operator;
  req.operator = { id, workspaceId, email, displayName, role };
  req.sessionId = session.id;
}
