import { notFound } from "next/navigation";

import DashboardHeader from "@/components/dashboard/dashboard-header";
import { Badge } from "@/components/ui/badge";
import { isVersionPageEnabled } from "@/lib/app-version-flag";
import { getAppVersionInfo } from "@/lib/app-version";

export const dynamic = "force-dynamic";

export default function VersionPage() {
  if (!isVersionPageEnabled()) notFound();

  const info = getAppVersionInfo();

  const rows: { label: string; value: string }[] = [
    { label: "Versión", value: `v${info.version}` },
    {
      label: "Commit",
      value: info.commit
        ? `${info.commit}${info.hasUncommittedChanges ? " (con cambios sin commitear)" : ""}`
        : "—",
    },
    { label: "Rama", value: info.branch ?? "—" },
    { label: "Entorno", value: info.environment },
    { label: "Next.js", value: info.nextVersion ?? "—" },
    { label: "Última migración", value: info.latestMigration ?? "—" },
  ];

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start gap-3">
        <DashboardHeader
          title="Versión"
          subtitle="Versión del sistema que está corriendo. Ver CHANGELOG.md para el detalle de cada versión."
        />
        <Badge variant="secondary">Solo visible en desarrollo</Badge>
      </div>

      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className="rounded-md border p-4">
            <dt className="text-xs text-muted-foreground">{row.label}</dt>
            <dd className="mt-1 text-sm font-medium break-all">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
