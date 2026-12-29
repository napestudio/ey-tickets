import { requireEventPageAccess } from "@/lib/auth/page-guards";

/**
 * Every /dashboard/evento/[id]/* page loads data by event id: check once, here,
 * that the event belongs to the user's producer (404 otherwise). Stricter
 * permissions per subroute are enforced by proxy.ts route rules and the pages.
 */
export default async function EventLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireEventPageAccess(id);
  return children;
}
