import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script without types
import { fallbackConfig, startGroqRelay } from "../../../scripts/groq-relay.mjs";
import { relayFallbackSince } from "../src/relay";

type Seen = { url?: string; authorization?: string; body: { model: string } };
const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));
const listening = async (server: Server) => {
  servers.push(server);
  if (!server.listening) await new Promise((r) => server.once("listening", r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};
const provider = (status: number, headers: Record<string, string>, reply: string, seen: Seen[]) =>
  listening(createServer(async (req: IncomingMessage, res) => {
    let text = "";
    for await (const c of req) text += c;
    seen.push({ url: req.url, authorization: req.headers.authorization, body: JSON.parse(text) });
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(JSON.stringify({ reply }));
  }).listen(0, "127.0.0.1"));
const ask = async (relay: string) =>
  fetch(`${relay}/openai/v1/chat/completions`, {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer groq-key" },
    body: JSON.stringify({ model: "openai/gpt-oss-20b", messages: [] }),
  });
const dailyLimit = { "retry-after": "605", "x-should-retry": "false" };

describe("groq relay fallback", () => {
  it("sends a request Groq can't serve soon to the fallback, with the fallback's key and model", async () => {
    const groq: Seen[] = [], other: Seen[] = [];
    const upstream = await provider(429, dailyLimit, "limit", groq);
    const baseUrl = `${await provider(200, {}, "from fallback", other)}/v1`;
    const relay = await listening(startGroqRelay(0, { upstream, fallback: { baseUrl, apiKey: "fallback-key", model: "other/model" } }));
    const res = await ask(relay);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: "from fallback" });
    expect(groq).toHaveLength(1); // no pointless retries
    expect(other).toMatchObject([{ url: "/v1/chat/completions", authorization: "Bearer fallback-key", body: { model: "other/model" } }]);
  });

  it("reports which fallback model answered since a given time, so records can name it", async () => {
    const upstream = await provider(429, dailyLimit, "limit", []);
    const baseUrl = `${await provider(200, {}, "from fallback", [])}/v1`;
    const relay = await listening(startGroqRelay(0, { upstream, fallback: { baseUrl, apiKey: "k", model: "other/model" } }));
    const start = Date.now();
    expect(await relayFallbackSince(start, relay)).toBeNull();
    await ask(relay);
    expect(await relayFallbackSince(start, relay)).toBe("other/model");
    expect(await relayFallbackSince(Date.now() + 1000, relay)).toBeNull();
  });

  it("answers unknown, not \"no fallback\", when the relay cannot be asked", async () => {
    expect(await relayFallbackSince(0, "http://127.0.0.1:1")).toBeUndefined();
  });

  it("stops waiting on short retries and uses the fallback before the caller would time out", async () => {
    const groq: Seen[] = [], other: Seen[] = [];
    const upstream = await provider(429, { "retry-after": "30" }, "per-minute limit", groq);
    const baseUrl = `${await provider(200, {}, "from fallback", other)}/v1`;
    const relay = await listening(startGroqRelay(0, { upstream, fallback: { baseUrl, apiKey: "k", model: "m" }, maxWaitMs: 100 }));
    expect(await (await ask(relay)).json()).toEqual({ reply: "from fallback" });
    expect(groq).toHaveLength(1);
  });

  it("without a fallback, passes the daily-limit 429 straight back", async () => {
    const groq: Seen[] = [];
    const relay = await listening(startGroqRelay(0, { upstream: await provider(429, dailyLimit, "limit", groq), fallback: null }));
    expect((await ask(relay)).status).toBe(429);
    expect(groq).toHaveLength(1);
  });

  it("is off unless both a key and a model are set, and defaults to NVIDIA", () => {
    expect(fallbackConfig({ FALLBACK_API_KEY: "k" })).toBeNull();
    expect(fallbackConfig({ FALLBACK_API_KEY: "k", FALLBACK_MODEL: "m" })).toEqual({ baseUrl: "https://integrate.api.nvidia.com/v1", apiKey: "k", model: "m" });
  });
});
