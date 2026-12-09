import type { PrismaClient } from "./generated/client";
import { seed } from "./seed";

/** Wipes every table and reseeds. Demo databases only. */
export async function resetDemo(prisma: PrismaClient) {
  if (process.env.DEMO_MODE !== "true") throw new Error("Refusing to reset: DEMO_MODE is not true.");
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) {
    const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} CASCADE`);
  }
  return seed(prisma);
}
