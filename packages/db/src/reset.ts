import type { PrismaClient } from "./generated/client";
import { seed } from "./seed";

/**
 * Wipes every table and reseeds. Demo databases only. Neon's free tier sometimes refuses a connection partway
 * through the seed ("can't reach database"), so it starts over: the truncate makes that safe.
 */
export async function resetDemo(prisma: PrismaClient, attempts = 3): ReturnType<typeof seed> {
  if (process.env.DEMO_MODE !== "true") throw new Error("Refusing to reset: DEMO_MODE is not true.");
  try {
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    if (tables.length) {
      const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} CASCADE`);
    }
    return await seed(prisma);
  } catch (err) {
    if (attempts <= 1 || !String(err).includes("Can't reach database server")) throw err;
    await new Promise((r) => setTimeout(r, 3000));
    return resetDemo(prisma, attempts - 1);
  }
}
