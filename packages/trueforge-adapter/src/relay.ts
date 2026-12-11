/**
 * Which model actually served: TrueForge only knows the model it asked for, so ask the Groq relay whether it
 * fell back since `sinceMs`. A model name = it did; null = it didn't; undefined = couldn't ask.
 * shortcut: relay-wide, not per request, so concurrent traffic can mark a clean run as fallback (never the reverse).
 */
export async function relayFallbackSince(
  sinceMs: number,
  relayUrl = `http://127.0.0.1:${process.env.GROQ_RELAY_PORT ?? 4300}`,
): Promise<string | null | undefined> {
  try {
    const res = await fetch(`${relayUrl}/_relay/stats`, { signal: AbortSignal.timeout(1000) });
    const stats = (await res.json()) as { lastFallbackAt?: number | null; fallbackModel?: string | null };
    if (!res.ok || stats.lastFallbackAt === undefined) return undefined;
    return stats.lastFallbackAt !== null && stats.lastFallbackAt >= sinceMs ? (stats.fallbackModel ?? "unknown") : null;
  } catch {
    return undefined;
  }
}
