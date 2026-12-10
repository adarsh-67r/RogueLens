import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../src/generated/client";
import { readTools } from "../src/read-tools";

const unreachable = new Error("Can't reach database server (C:\\server\\path.ts)");
const fake = (findFirst: () => Promise<null>) => ({ syntheticOrder: { findFirst } }) as unknown as PrismaClient;

describe("read tools when the database drops", () => {
  it("retries once", async () => {
    const findFirst = vi.fn<() => Promise<null>>().mockRejectedValueOnce(unreachable).mockResolvedValue(null);
    expect((await readTools(fake(findFirst), "w").getOrder("ord_x")).status).toBe("NOT_FOUND");
    expect(findFirst).toHaveBeenCalledTimes(2);
  });

  it("then answers with a fixed error that leaks nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await readTools(fake(() => Promise.reject(unreachable)), "w").getOrder("ord_x");
    expect(result).toMatchObject({ status: "ERROR", code: "DATA_UNAVAILABLE" });
    expect(JSON.stringify(result)).not.toContain("path.ts");
  });
});
