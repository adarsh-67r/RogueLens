import { execSync } from "node:child_process";
import { config } from "dotenv";

/** Applies committed migrations to the test database before any suite runs. */
export default function setup() {
  config({ quiet: true });
  const url = process.env.TEST_DATABASE_URL;
  // The .env template ships placeholder URLs; treat them as unset.
  if (!url || url.includes("ep-XXXX")) {
    console.warn("TEST_DATABASE_URL not set: database and API tests will be skipped.");
    return;
  }
  execSync("pnpm exec prisma migrate deploy", {
    cwd: "packages/db",
    stdio: "inherit",
    env: { ...process.env, DIRECT_DATABASE_URL: url },
  });
}
