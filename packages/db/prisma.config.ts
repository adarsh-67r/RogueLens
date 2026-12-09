import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: "../../.env", quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Migrations need Neon's direct (non-pooled) connection.
  // Read lazily: `prisma generate` works without a database URL.
  datasource: { url: process.env.DIRECT_DATABASE_URL ?? "" },
});
