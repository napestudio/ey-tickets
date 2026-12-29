import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";

const connectionString = process.env.DATABASE_URL ?? "";

// PRISMA_QUERY_LOG=1 prints every query with its duration — used to measure
// dashboard pages before/after performance changes (see skill
// dashboard-data-loading). Off by default.
const queryLogEnabled = process.env.PRISMA_QUERY_LOG === "1";

function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString,
    max: 10,
    idleTimeoutMillis: 10_000,
    // pg waits forever for a free connection by default; fail fast instead
    // (also covers Neon cold starts).
    connectionTimeoutMillis: 10_000,
  });

  const log: Prisma.LogDefinition[] = queryLogEnabled
    ? [{ emit: "event", level: "query" }]
    : [];

  const client = new PrismaClient({ adapter, log });

  if (queryLogEnabled) {
    client.$on("query", (event: Prisma.QueryEvent) => {
      const sql = event.query.replace(/\s+/g, " ").slice(0, 200);
      console.info(`[db] ${event.duration}ms ${sql}`);
    });
  }

  return client;
}

// Reuse one client (and its connection pool) across dev hot reloads instead
// of opening a new pool on every reload.
const globalForPrisma = globalThis as unknown as {
  prisma?: ReturnType<typeof createPrismaClient>;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
