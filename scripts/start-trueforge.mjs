// Starts the local TrueForge server (pinned) with RogueLens settings. Usage: pnpm trueforge
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { startGroqRelay } from "./groq-relay.mjs";

const dataDir = fileURLToPath(new URL("../.trueforge/", import.meta.url));
mkdirSync(dataDir, { recursive: true });

// TrueForge reaches Groq through this relay (see groq-relay.mjs for why).
const relay = startGroqRelay(Number(process.env.GROQ_RELAY_PORT ?? 4300));

const child = spawn("npx", ["-y", "@truefoundry/trueforge@0.188.0"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    SQLITE_PATH: `${dataDir}db.sqlite`,
    // TrueForge's SSRF guard blocks loopback MCP URLs. Allow only our local MCP server's host; the guard stays on.
    OUTBOUND_URL_ALLOWED_HOSTS: JSON.stringify(["127.0.0.1", "localhost"]),
  },
});
child.on("exit", (code) => {
  relay.close();
  process.exit(code ?? 0);
});
