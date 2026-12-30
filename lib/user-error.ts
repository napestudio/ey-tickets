/**
 * User-facing errors thrown by server actions.
 *
 * In production builds Next.js replaces the message of ANY error thrown by a
 * server action with a generic "An error occurred in the Server Components
 * render…" text, so a toast that shows `error.message` works in `pnpm dev` and
 * silently breaks in production. Next.js does keep the error's `digest` (it
 * "respects the original digest", see next/dist/server/app-render/
 * create-error-handler.js), so UserError carries its message there.
 *
 * Rules:
 * - Server: throw `new UserError("…")` (Spanish UI copy) for expected errors
 *   the user must read: permissions, suspended producer, limits, stock and
 *   seat validations, "not found". Plain `Error` = internal, never shown.
 * - Server, in a catch block: `rethrowUnlessUserError(error, "…")` so a
 *   UserError thrown inside the try keeps its message.
 * - Client: `getActionErrorMessage(error, "fallback")`, never `error.message`.
 *
 * This module has no imports on purpose: it is used from "use server" files,
 * from lib/api and from client components.
 */

const DIGEST_PREFIX = "EY_USER_ERROR:";

export class UserError extends Error {
  readonly digest: string;

  constructor(message: string) {
    super(message);
    this.name = "UserError";
    this.digest = DIGEST_PREFIX + message;
  }
}

export function isUserError(error: unknown): error is UserError {
  return error instanceof UserError;
}

/**
 * The message to show for an error thrown by a server action: the UserError
 * text (dev and production alike), or `fallback` for anything else, so
 * internal details never reach the UI and dev behaves like production.
 */
export function getActionErrorMessage<F extends string | undefined>(
  error: unknown,
  fallback: F,
): string | F {
  if (typeof error === "object" && error !== null && "digest" in error) {
    const { digest } = error as { digest?: unknown };
    if (typeof digest === "string" && digest.startsWith(DIGEST_PREFIX)) {
      return digest.slice(DIGEST_PREFIX.length);
    }
  }
  return fallback;
}

/**
 * For catch blocks of server actions: a UserError raised inside the try goes
 * through untouched; anything else is logged on the server and replaced by a
 * generic (internal) error, as these blocks did before.
 */
export function rethrowUnlessUserError(error: unknown, message: string): never {
  if (error instanceof UserError) throw error;
  console.error(error);
  throw new Error(message);
}
