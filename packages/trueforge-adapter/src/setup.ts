import { createSdkClient, type AdapterOptions } from "./client";

export const GROQ_PROVIDER = "groq";
/**
 * TrueForge reaches Groq through the local relay in scripts/groq-relay.mjs (started by `pnpm trueforge`),
 * which strips the `reasoning_content` field Groq rejects. Override with GROQ_BASE_URL.
 */
export const GROQ_BASE_URL = process.env.GROQ_BASE_URL ?? "http://127.0.0.1:4300/openai/v1";

/** TrueForge resource names allow only lowercase letters, digits and hyphens (no dots). */
export const toResourceName = (modelId: string) =>
  modelId.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);

/**
 * TrueForge has no built-in Groq provider, so Groq is registered as a `custom`
 * OpenAI-compatible provider. Models are then addressed as `groq/<name>`.
 */
export async function configureGroqProvider(apiKey: string, modelIds: string[], opts: AdapterOptions = {}) {
  const client = createSdkClient(opts);
  await client.settings.modelProviders.createOrUpdate({
    manifest: {
      type: "custom",
      name: GROQ_PROVIDER,
      baseUrl: GROQ_BASE_URL,
      auth: { apiKey },
      models: modelIds.map((modelId) => ({ modelId, name: toResourceName(modelId), properties: {} })),
    },
  });
  return modelIds.map((m) => `${GROQ_PROVIDER}/${toResourceName(m)}`);
}

/** Registers (or updates) a SKILL.md that TrueForge fetches from a public git repo, pinned to `ref`. */
export async function registerGitSkill(
  input: { name: string; description: string; url: string; ref: string; path?: string },
  opts: AdapterOptions = {},
) {
  await createSdkClient(opts).settings.skills.createOrUpdate({ manifest: { type: "git", ...input } });
}

/** Registers (or updates) a remote Streamable HTTP MCP server with static header auth. */
export async function registerRemoteMcpServer(
  input: { name: string; url: string; description: string; headers?: Record<string, string> },
  opts: AdapterOptions = {},
) {
  const client = createSdkClient(opts);
  await client.settings.mcpServers.createOrUpdate({
    manifest: {
      type: "remote",
      name: input.name,
      url: input.url,
      description: input.description,
      ...(input.headers && { auth: { type: "header", headers: input.headers } }),
    },
  });
}
