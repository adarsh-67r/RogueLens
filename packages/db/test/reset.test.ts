import { describe, expect, it } from "vitest";
import { resetDemo } from "../src/reset";
import type { PrismaClient } from "../src/generated/client";

const failing = (message: string) => {
  let calls = 0;
  const prisma = { $queryRaw: async () => { calls++; throw new Error(message); } } as unknown as PrismaClient;
  return { prisma, calls: () => calls };
};

describe("resetDemo", () => {
  it("starts over when the database is briefly unreachable, then gives up", async () => {
    const db = failing("Can't reach database server at x");
    await expect(resetDemo(db.prisma, 2)).rejects.toThrow("Can't reach");
    expect(db.calls()).toBe(2);
  });

  it("does not retry other errors", async () => {
    const db = failing("permission denied");
    await expect(resetDemo(db.prisma)).rejects.toThrow("permission denied");
    expect(db.calls()).toBe(1);
  });
});
