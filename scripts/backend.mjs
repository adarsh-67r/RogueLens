// The backend for a small host (Render free: 512 MB, 0.15 CPU) as two processes instead of seven:
// TrueForge, and this one running the Groq relay, MCP server and API. Launchers (pnpm, npx, tsx CLI) cost ~460 MB.
// Run with: node --import tsx scripts/backend.mjs. When TrueForge exits, so does this process; the host restarts it.
await import("./start-trueforge.mjs");
await import("../apps/mcp-server/src/main.ts");
await import("../apps/api/src/main.ts");
