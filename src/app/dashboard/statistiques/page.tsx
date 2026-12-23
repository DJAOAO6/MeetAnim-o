import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StatsView } from "@/components/stats/stats-view";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { getStatsData, getStatsServiceOptions } from "@/lib/stats";
import { monthId } from "@/lib/stats-periods";
import type { StatsFilters } from "@/data/stats";
import { ModuleClosed } from "@/components/modules/module-closed";
import { hasModule } from "@/lib/modules";

export const metadata: Metadata = { title: "Statistiques" };

export default async function StatisticsPage() {
  const user = await requireUser();
  if (!hasPermission(user, "VIEW_FINANCES")) redirect("/dashboard");
  if (!hasModule(user.modules, "STATISTICS")) return <ModuleClosed moduleKey="STATISTICS" />;

  const reminders = hasModule(user.modules, "REMINDERS");
  const defaultFilters: StatsFilters = { period: "month", anchor: monthId(new Date()), serviceId: "all", species: "all", place: "all", startDate: "", endDate: "" };
  const [initialStats, serviceOptions] = await Promise.all([
    getStatsData(defaultFilters, { reminders }),
    getStatsServiceOptions(),
  ]);

  return <StatsView initialStats={initialStats} initialFilters={defaultFilters} serviceOptions={serviceOptions} />;
}
