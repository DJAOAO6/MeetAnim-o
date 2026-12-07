import type { Metadata } from "next";
import { RemindersView } from "@/components/reminders/reminders-view";
import { getReminderClientOptions, getReminders, getReminderStats } from "@/lib/reminders";
import { getBusinessProfile, getReminderSettings } from "@/lib/business-profile-actions";
import { ModuleClosed } from "@/components/modules/module-closed";
import { hasModule } from "@/lib/modules";
import { requireUser } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Relances" };

export default async function RappelsPage({ searchParams }: { searchParams: Promise<{ filtre?: string }> }) {
  const moduleUser = await requireUser();
  if (!hasModule(moduleUser.modules, "REMINDERS")) return <ModuleClosed moduleKey="REMINDERS" />;
  const [reminders, stats, clientOptions, profile, reminderSettings] = await Promise.all([
    getReminders(),
    getReminderStats(),
    getReminderClientOptions(),
    getBusinessProfile(),
    getReminderSettings(),
  ]);

  // « ?filtre=a-relancer » : depuis l'accueil et la cloche, la liste ouvre
  // sur ce qu'on vient de cliquer (audit du 2026-12-07, A11).
  const { filtre } = await searchParams;
  return <RemindersView dueOnly={filtre === "a-relancer"} initialReminders={reminders} initialStats={stats} clientOptions={clientOptions} professionalSlug={profile.slug} messageTemplate={reminderSettings.messageTemplate} />;
}
