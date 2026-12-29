// Server-only: uses node:child_process / node:fs. Import it only from Server
// Components (currently just /dashboard/configuracion/version).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import packageJson from "@/package.json";

export type AppVersionInfo = {
  /** package.json "version" — the single source of truth (see CHANGELOG.md). */
  version: string;
  commit: string | null;
  branch: string | null;
  /** null when git is not available. */
  hasUncommittedChanges: boolean | null;
  environment: string;
  nextVersion: string | null;
  /** Newest folder in prisma/migrations (what this code expects in the DB). */
  latestMigration: string | null;
};

function runGit(args: string[]): string | null {
  try {
    return execFileSync("git", args, {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 2_000,
    }).trim();
  } catch {
    return null;
  }
}

function readNextVersion(): string | null {
  try {
    const raw = readFileSync(
      path.join(process.cwd(), "node_modules", "next", "package.json"),
      "utf8",
    );
    const parsed: { version?: unknown } = JSON.parse(raw);
    return typeof parsed.version === "string" ? parsed.version : null;
  } catch {
    return null;
  }
}

function readLatestMigration(): string | null {
  const dir = path.join(process.cwd(), "prisma", "migrations");
  if (!existsSync(dir)) return null;
  try {
    const names = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    return names.at(-1) ?? null;
  } catch {
    return null;
  }
}

export function getAppVersionInfo(): AppVersionInfo {
  const status = runGit(["status", "--porcelain"]);
  return {
    version: packageJson.version,
    commit:
      process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ??
      runGit(["rev-parse", "--short", "HEAD"]),
    branch:
      process.env.VERCEL_GIT_COMMIT_REF ??
      runGit(["rev-parse", "--abbrev-ref", "HEAD"]),
    hasUncommittedChanges: status === null ? null : status.length > 0,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "unknown",
    nextVersion: readNextVersion(),
    latestMigration: readLatestMigration(),
  };
}
