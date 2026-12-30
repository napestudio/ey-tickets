import { cache } from "react";
import { getServerSession } from "next-auth";

import { authOptions } from "@/app/api/auth/[...nextauth]/options";

/**
 * Cached wrapper around getServerSession.
 * React's cache() deduplicates calls within the same server request render tree,
 * so multiple Server Components calling getSession() in the same request
 * only execute the underlying getServerSession once.
 *
 * When the jwt callback returns null (the user was deleted), next-auth v4 still
 * builds a session object without `id`/role/producer in RSC. Treat that as
 * logged out so every `if (!session)` check behaves as expected.
 */
export const getSession = cache(async () => {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return null;
  return session;
});
