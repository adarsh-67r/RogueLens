// Starts the local TrueForge server (pinned) with RogueLens settings. Usage: pnpm trueforge
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { fallbackConfig, startGroqRelay } from "./groq-relay.mjs";

const dataDir = fileURLToPath(new URL("../.trueforge/", import.meta.url));
mkdirSync(dataDir, { recursive: true });

// TrueForge reaches Groq through this relay (see groq-relay.mjs for why). .env is read only for the relay's
// fallback settings; it is deliberately not passed to TrueForge, which would pick up DATABASE_URL.
const envFile = new URL("../.env", import.meta.url);
const dotenv = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
const fallback = fallbackConfig({ ...dotenv, ...process.env });
console.log(fallback ? `groq relay: fallback model ${fallback.model} when Groq is rate limited` : "groq relay: no fallback provider configured");
const relay = startGroqRelay(Number(process.env.GROQ_RELAY_PORT ?? 4300), { fallback });

// TRUEFORGE_BIN (an installed `trueforge`) skips npx, whose wrapper process costs ~115 MB on a 512 MB host.
const [cmd, args] = process.env.TRUEFORGE_BIN ? [process.env.TRUEFORGE_BIN, []] : ["npx", ["-y", "@truefoundry/trueforge@0.188.0"]];
const child = spawn(cmd, args, {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    SQLITE_PATH: `${dataDir}db.sqlite`,
    // TrueForge listens on PORT; hosts like Render set PORT for the API, so pin TrueForge's own.
    PORT: new URL(process.env.TRUEFORGE_BASE_URL ?? "http://localhost:8790").port || "8790",
    // TrueForge's SSRF guard blocks loopback MCP URLs. Allow only our local MCP server's host; the guard stays on.
    OUTBOUND_URL_ALLOWED_HOSTS: JSON.stringify(["127.0.0.1", "localhost"]),
  },
});
child.on("exit", (code) => {
  relay.close();
  process.exit(code ?? 0);
});
