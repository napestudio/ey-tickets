/**
 * Single switch for the version page (/dashboard/configuracion/version).
 * For now it is only visible while running `pnpm dev`. To expose it in other
 * environments, change only this function.
 *
 * Kept free of Node imports so the sidebar nav config can use it too.
 */
export function isVersionPageEnabled(): boolean {
  return process.env.NODE_ENV === "development";
}
