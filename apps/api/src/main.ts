import { config } from "dotenv";

config({ path: new URL("../../../.env", import.meta.url), quiet: true });

const { buildServer } = await import("./server");
const app = await buildServer();
const port = Number(new URL(process.env.API_BASE_URL ?? "http://localhost:4000").port || 4000);
await app.listen({ port, host: "127.0.0.1" });
