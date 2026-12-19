import type { Metadata } from "next";
import { SectorsView } from "@/components/sectors/sectors-view";
import { ModuleClosed } from "@/components/modules/module-closed";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { hasModule } from "@/lib/modules";
import { currentDb } from "@/lib/organization";
import { getSectorsPageData } from "@/lib/sectors";

export const metadata: Metadata = { title: "Secteurs d’intervention" };

export default async function SecteursPage() {
  const user = await requireUser();
  if (!hasModule(user.modules, "TOURS")) return <ModuleClosed moduleKey="TOURS" />;
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) {
    return <p className="rounded-xl border border-animeo-border bg-animeo-surface p-5 text-sm text-animeo-muted">Les secteurs d’intervention sont gérés par le titulaire du compte.</p>;
  }
  const data = await getSectorsPageData(await currentDb());
  return <SectorsView data={data} />;
}
