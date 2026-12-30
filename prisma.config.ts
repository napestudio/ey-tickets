import "dotenv/config";
import { defineConfig } from "prisma/config";

// CLI connection. On Neon, set DIRECT_URL to the non-pooler host: Prisma
// Migrate uses advisory locks, which PgBouncer (transaction mode) breaks.
// The app runtime keeps using the pooled DATABASE_URL (lib/prisma.ts).
const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;

// Guard: commands that can drop data (`migrate dev` may offer a reset on
// drift, `migrate reset` wipes the DB, `db push` is banned by CLAUDE.md) only
// run against a local database, or a host explicitly allowed for dev work
// (e.g. a Neon dev branch) via MIGRATE_DEV_ALLOWED_HOST. `migrate deploy`,
// `migrate status`, `migrate resolve` and `migrate diff` are not affected.
assertSafeDestructiveCommand(process.argv.slice(2), url);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url,
  },
});

function assertSafeDestructiveCommand(args: string[], configUrl?: string) {
  const command = args.filter((arg) => !arg.startsWith("-")).slice(0, 2).join(" ");
  const isDestructive =
    command === "migrate dev" || command === "migrate reset" || command === "db push";
  if (!isDestructive) return;

  // `migrate dev --url <x>` bypasses the config datasource: check that one too.
  const urlFlagIndex = args.indexOf("--url");
  const targetUrl = urlFlagIndex >= 0 ? args[urlFlagIndex + 1] : configUrl;
  if (!targetUrl) return; // Prisma itself will fail with "no datasource url".

  let host: string;
  try {
    host = new URL(targetUrl).hostname;
  } catch {
    throw new Error(`[prisma.config] No se pudo leer el host de la URL de la base para "${command}".`);
  }

  const allowedHosts = ["localhost", "127.0.0.1", "::1", process.env.MIGRATE_DEV_ALLOWED_HOST];
  if (!allowedHosts.includes(host)) {
    throw new Error(
      `[prisma.config] Se bloqueó "prisma ${command}" contra ${host}: solo se permite contra una base local ` +
        `(o el host de MIGRATE_DEV_ALLOWED_HOST, ej. una branch de Neon de desarrollo). ` +
        `Para aplicar migraciones en producción usá "pnpm db:deploy".`,
    );
  }
}
