import { config } from "dotenv";

config({ quiet: true });
// The .env template ships placeholder URLs; treat them as unset so DB suites skip.
if (process.env.TEST_DATABASE_URL?.includes("ep-XXXX")) delete process.env.TEST_DATABASE_URL;
// Tests never touch the demo database, and reset needs demo mode.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.DEMO_MODE = "true";
process.env.DEMO_OPERATOR_EMAIL ??= "operator@demo.roguelens.local";
process.env.DEMO_OPERATOR_PASSWORD ??= "test-password-123";
