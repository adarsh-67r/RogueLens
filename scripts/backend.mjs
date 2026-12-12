// The backend for a small host (Render free: 512 MB, 0.15 CPU) as two processes instead of seven:
// TrueForge, and this one running the Groq relay, MCP server and API. Launchers (pnpm, npx, tsx CLI) cost ~460 MB.
// Run with: node --import tsx scripts/backend.mjs. When TrueForge exits, so does this process; the host restarts it.
// The API opens its port first, so a waking host can sign people in and show the console while TrueForge
// (needed only for new runs and investigations; /api/health reports it) boots without competing for the CPU.
await import("../apps/api/src/main.ts");
await import("../apps/mcp-server/src/main.ts");
await import("./start-trueforge.mjs");
