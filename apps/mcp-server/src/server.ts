import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { localhostHostValidation, NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import { McpServer } from "@modelcontextprotocol/server";
import { evaluateGuard as evaluateGuardInProcess, type PrismaClient } from "@rogue-agent/db";
import type { GuardFn } from "./guard";
import { readIdentity } from "./identity";
import { registerBusinessTools } from "./tools/business";
import { registerControlTools } from "./tools/control";
import { registerEvidenceTools } from "./tools/evidence";
import { registerReplayTools } from "./tools/replay";

function bearerMatches(header: string | undefined, token: string) {
  const given = Buffer.from(header?.replace(/^Bearer\s+/i, "") ?? "");
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function deny(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ error: message }));
}

/** Stateless Streamable HTTP MCP server: one McpServer per request, scoped to the caller's identity. */
export function createMcpHttpServer(opts: { prisma: PrismaClient; token: string; guard?: GuardFn }) {
  // main.ts always passes httpGuard (the API decides); the in-process default exists for tests.
  const guard: GuardFn = opts.guard ?? ((who, tool) => evaluateGuardInProcess(opts.prisma, who, tool));
  if (opts.token.length < 16) throw new Error("MCP_INTERNAL_TOKEN must be at least 16 characters.");
  const validateHost = localhostHostValidation();

  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    if (!validateHost(req, res)) return;
    const path = req.url?.split("?")[0];
    if (path !== "/mcp" && path !== "/control" && path !== "/replay" && path !== "/evidence") return deny(res, 404, "Not found");
    if (!bearerMatches(req.headers.authorization, opts.token)) return deny(res, 401, "Unauthorized");
    const who = readIdentity(req.headers);
    if (!who) return deny(res, 400, "Missing or invalid x-rogue-workspace-id / x-rogue-agent-id headers");

    let server: McpServer;
    if (path === "/control") {
      const incidentId = req.headers["x-rogue-incident-id"];
      if (typeof incidentId !== "string" || !/^[0-9a-f-]{36}$/i.test(incidentId)) return deny(res, 400, "Missing x-rogue-incident-id header");
      server = new McpServer({ name: "roguelens-control", version: "0.1.0" });
      registerControlTools(server, opts.prisma, who, incidentId);
    } else if (path === "/evidence") {
      server = new McpServer({ name: "roguelens-evidence", version: "0.1.0" });
      registerEvidenceTools(server, opts.prisma, who);
    } else if (path === "/replay") {
      const contextId = req.headers["x-rogue-replay-context-id"];
      if (typeof contextId !== "string" || !/^[0-9a-f-]{36}$/i.test(contextId)) return deny(res, 400, "Missing x-rogue-replay-context-id header");
      server = new McpServer({ name: "roguelens-replay", version: "0.1.0" });
      registerReplayTools(server, opts.prisma, who, contextId);
    } else {
      server = new McpServer({ name: "roguelens-business", version: "0.1.0" });
      registerBusinessTools(server, opts.prisma, who, guard);
    }
    const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => void server.close());
    await server.connect(transport);
    await transport.handleRequest(req, res);
  });
}
