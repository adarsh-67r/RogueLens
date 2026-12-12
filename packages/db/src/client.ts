import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client";

export function createPrisma(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error("DATABASE_URL is not set (see .env.example).");
  // Neon drops idle connections (and suspends free-tier compute after ~5 min). Close ours first (60 s, so a
  // short pause does not cost a new TLS handshake), and
  // log a dropped idle connection instead of letting the pool's 'error' event crash the process.
  const adapter = new PrismaPg(
    { connectionString, idleTimeoutMillis: 60_000, connectionTimeoutMillis: 15_000 },
    { onPoolError: (err) => console.warn(`[db] idle connection dropped: ${err.message}`) },
  );
  return new PrismaClient({ adapter });
}
