import { config } from "dotenv";
import { createPrisma } from "./client";
import { resetDemo } from "./reset";
import { seed } from "./seed";

config({ path: new URL("../../../.env", import.meta.url), quiet: true });

const command = process.argv[2];
const prisma = createPrisma();
try {
  const summary = command === "reset" ? await resetDemo(prisma) : await seed(prisma);
  console.log(`${command} complete`, summary);
} finally {
  await prisma.$disconnect();
}
