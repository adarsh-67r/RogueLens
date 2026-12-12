// `pnpm demo`: starts the whole local stack in one terminal and restarts any service that exits.
// The MCP server once died mid-rehearsal with no stack trace; a restart brings it back within seconds.
// API and MCP run without file watching, so editing code during a recording can't restart them.
import { spawn } from "node:child_process";

const services = [
  { name: "trueforge", cmd: "node scripts/start-trueforge.mjs" },
  { name: "mcp", cmd: "pnpm --filter @rogue-agent/mcp-server start" },
  { name: "api", cmd: "pnpm --filter @rogue-agent/api start" },
  { name: "web", cmd: `pnpm --filter web ${process.env.NODE_ENV === "production" ? "start" : "dev"}` },
];
const MAX_QUICK_EXITS = 5; // a service that keeps dying within 30 s is broken, not unlucky
let stopping = false;
const children = new Set();

function start(service, quickExits = 0) {
  const startedAt = Date.now();
  const child = spawn(service.cmd, { shell: true, stdio: ["ignore", "pipe", "pipe"] });
  children.add(child);
  const prefix = `[${service.name.padEnd(9)}] `;
  const relay = (stream, out) => {
    let rest = "";
    stream.on("data", (chunk) => {
      const lines = (rest + chunk).split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) out.write(prefix + line + "\n");
    });
  };
  relay(child.stdout, process.stdout);
  relay(child.stderr, process.stderr);
  child.on("exit", (code) => {
    children.delete(child);
    if (stopping) return;
    const quick = Date.now() - startedAt < 30_000 ? quickExits + 1 : 0;
    if (quick >= MAX_QUICK_EXITS) {
      console.error(`${prefix}exited ${quick} times in a row; not restarting. Fix it and run pnpm demo again.`);
      return;
    }
    console.error(`${prefix}exited (code ${code}); restarting in 3 s`);
    setTimeout(() => start(service, quick), 3000);
  });
}

function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    // shell: true wraps each service, so kill the whole process tree.
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(0), 1500);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

const noWeb = process.argv.includes("--no-web"); // backend container: the web app is deployed separately
for (const service of services) if (!(noWeb && service.name === "web")) start(service);
console.log("RogueLens is starting. Console: http://localhost:3000/app  (Ctrl+C stops everything)");
