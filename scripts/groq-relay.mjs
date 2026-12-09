// Local relay between TrueForge and Groq.
// Why: TrueForge (via @ai-sdk/openai-compatible) replays model reasoning as `reasoning_content` on
// assistant messages, and Groq rejects that field with a 400, so every multi-step turn fails after the
// first tool call. This strips that one field from outgoing messages and passes everything else
// (headers, auth, streaming responses) through unchanged.
// It also waits and retries on 429: Groq's free tier allows 8,000 tokens/minute, and one refund case
// can use most of that, so without this every batch fails partway.
import { createServer } from "node:http";
import { Readable } from "node:stream";

const UPSTREAM = "https://api.groq.com";
const HOP_HEADERS = new Set(["host", "content-length", "connection", "accept-encoding"]);

export function stripReasoning(body) {
  if (!Array.isArray(body?.messages)) return body;
  return { ...body, messages: body.messages.map(({ reasoning_content, reasoning, ...m }) => m) };
}

const MAX_RETRIES = 6;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Delay Groq asks for (retry-after seconds, or "try again in 1.2s" / "780ms" in the message), capped at 30s. */
export function retryDelayMs(headers, text) {
  const header = Number(headers.get("retry-after"));
  const m = /try again in ([\d.]+)(ms|s)/.exec(text ?? "");
  const fromText = m ? Number(m[1]) * (m[2] === "ms" ? 1 : 1000) : NaN;
  const ms = Number.isFinite(fromText) ? fromText : Number.isFinite(header) && header > 0 ? header * 1000 : 2000;
  return Math.min(Math.ceil(ms) + 250, 30_000);
}

async function fetchWithRetry(url, init) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);
    if (res.status !== 429 || attempt >= MAX_RETRIES) return res;
    const wait = retryDelayMs(res.headers, await res.text());
    console.log(`groq relay: 429, retrying in ${wait}ms (attempt ${attempt + 1}/${MAX_RETRIES})`);
    await sleep(wait);
  }
}

export function startGroqRelay(port = 4300) {
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      let body = chunks.length ? Buffer.concat(chunks) : undefined;
      if (body && String(req.headers["content-type"]).includes("json")) {
        body = JSON.stringify(stripReasoning(JSON.parse(body.toString("utf8"))));
      }
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !HOP_HEADERS.has(k)));
      const upstream = await fetchWithRetry(UPSTREAM + req.url, { method: req.method, headers, body });
      res.writeHead(upstream.status, Object.fromEntries([...upstream.headers].filter(([k]) => !["content-encoding", "content-length", "transfer-encoding"].includes(k))));
      if (upstream.body) Readable.fromWeb(upstream.body).pipe(res);
      else res.end();
    } catch (err) {
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: `groq relay: ${err.message}` } }));
    }
  });
  server.listen(port, "127.0.0.1");
  return server;
}

if (import.meta.url === `file:///${process.argv[1]?.replaceAll("\\", "/")}`) {
  startGroqRelay(Number(process.env.GROQ_RELAY_PORT ?? 4300));
  console.log("groq relay on 127.0.0.1:4300");
}
