import { config } from "dotenv";

config({ path: new URL("../../../.env", import.meta.url), quiet: true });

const { createPrisma } = await import("@rogue-agent/db");
const { createMcpHttpServer } = await import("./server");
const { httpGuard } = await import("./guard");

const url = new URL(process.env.MCP_SERVER_URL ?? "http://localhost:4100/mcp");
const token = process.env.MCP_INTERNAL_TOKEN;
if (!token) throw new Error("MCP_INTERNAL_TOKEN is not set.");

createMcpHttpServer({
  prisma: createPrisma(),
  token,
  guard: httpGuard({ apiBaseUrl: process.env.API_BASE_URL ?? "http://localhost:4000", token }),
}).listen(Number(url.port || 4100), "127.0.0.1", () =>
  console.log(`roguelens MCP server on http://127.0.0.1:${url.port || 4100}/mcp`),
);
