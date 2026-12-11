// Local relay between TrueForge and Groq.
// Why: TrueForge (via @ai-sdk/openai-compatible) replays model reasoning as `reasoning_content` on
// assistant messages, and Groq rejects that field with a 400, so every multi-step turn fails after the
// first tool call. This strips that one field from outgoing messages and passes everything else
// (headers, auth, streaming responses) through unchanged.
// It also waits and retries on 429: Groq's free tier allows 8,000 tokens/minute, and one refund case
// can use most of that, so without this every batch fails partway.
// When Groq can't serve a request soon (its daily limit), it can send it to a fallback OpenAI-compatible provider.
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

/** The daily limit: Groq says not to retry, or asks for longer than a minute. Waiting 30s at a time can't help. */
const cannotRetrySoon = (headers) => headers.get("x-should-retry") === "false" || Number(headers.get("retry-after")) > 60;

/** Off unless FALLBACK_API_KEY and FALLBACK_MODEL are both set. */
export function fallbackConfig(env) {
  if (!env.FALLBACK_API_KEY || !env.FALLBACK_MODEL) return null;
  const baseUrl = (env.FALLBACK_BASE_URL || "https://integrate.api.nvidia.com/v1").replace(/\/$/, "");
  return { baseUrl, apiKey: env.FALLBACK_API_KEY, model: env.FALLBACK_MODEL };
}

/** TrueForge gives up on a reply after a few minutes, so with a fallback available don't spend them all waiting. */
const MAX_WAIT_MS = 60_000;

async function fetchWithRetry(url, init, maxWaitMs = Infinity) {
  let waited = 0;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, init);
    if (res.status !== 429 || attempt >= MAX_RETRIES || cannotRetrySoon(res.headers)) return res;
    const text = await res.text();
    const wait = retryDelayMs(res.headers, text);
    waited += wait;
    if (waited > maxWaitMs) return new Response(text, { status: 429, headers: { "content-type": "application/json" } });
    console.log(`groq relay: 429, retrying in ${wait}ms (attempt ${attempt + 1}/${MAX_RETRIES})`);
    await sleep(wait);
  }
}

export function startGroqRelay(port = 4300, { upstream: groqUrl = UPSTREAM, fallback = null, maxWaitMs = MAX_WAIT_MS } = {}) {
  let lastFallbackAt = null; // read by the API, so records can name the model that actually answered
  const server = createServer(async (req, res) => {
    if (req.url === "/_relay/stats") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ lastFallbackAt, fallbackModel: fallback?.model ?? null }));
    }
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      let body = chunks.length ? Buffer.concat(chunks) : undefined;
      if (body && String(req.headers["content-type"]).includes("json")) {
        body = JSON.stringify(stripReasoning(JSON.parse(body.toString("utf8"))));
      }
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !HOP_HEADERS.has(k)));
      const started = Date.now();
      let upstream = await fetchWithRetry(groqUrl + req.url, { method: req.method, headers, body }, fallback ? maxWaitMs : Infinity);
      if (upstream.status === 429 && fallback && typeof body === "string" && req.url.endsWith("/chat/completions")) {
        console.log(`groq relay: Groq is rate limited, using fallback model ${fallback.model}`);
        upstream = await fetchWithRetry(fallback.baseUrl + req.url.replace(/^\/openai\/v1/, ""), {
          method: req.method,
          headers: { ...headers, authorization: `Bearer ${fallback.apiKey}` }, // the Groq key never leaves for another provider
          body: JSON.stringify({ ...JSON.parse(body), model: fallback.model }),
        });
        if (upstream.ok) lastFallbackAt = Date.now();
        else console.log(`groq relay: fallback answered ${upstream.status}`);
      }
      const seconds = Math.round((Date.now() - started) / 1000);
      if (seconds >= 5) console.log(`groq relay: replied ${upstream.status} after ${seconds}s (${String(body ?? "").length} bytes sent)`);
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
  startGroqRelay(Number(process.env.GROQ_RELAY_PORT ?? 4300), { fallback: fallbackConfig(process.env) });
  console.log("groq relay on 127.0.0.1:4300");
}
