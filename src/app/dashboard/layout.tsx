import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { AppointmentsProvider } from "@/components/appointments/appointments-context";
import { ConfirmProvider } from "@/components/ui/confirm-provider";
import { GlobalAppointmentsManager } from "@/components/appointments/global-appointments-manager";
import { SessionKeeper } from "@/components/auth/session-keeper";
import { DayCopyKeeper } from "@/components/offline/day-copy";
import { offlineDayEnabled } from "@/lib/offline/enabled";
import { CurrentUserProvider } from "@/components/auth/current-user-provider";
import { DashboardFloatingActions } from "@/components/dashboard/dashboard-floating-actions";
import { DashboardRealtimeRefresh } from "@/components/dashboard/dashboard-realtime-refresh";
import { RemindersProvider } from "@/components/dashboard/reminders-context";
import { DashboardSidebar } from "@/components/layout/dashboard-sidebar";
import { DashboardTopBar } from "@/components/layout/dashboard-top-bar";
import { SidebarProvider } from "@/components/layout/sidebar-provider";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { HandheldRuntime } from "@/components/layout/handheld-runtime";
import { appMetadata } from "@/lib/app-metadata";
import { appVersion } from "@/lib/app-version";
import { RELEASE_NOTES } from "@/data/release-notes";
import { DashboardThemeProvider } from "@/components/theme/dashboard-theme-provider";
import { defaultAppointmentRange, getAppointments } from "@/lib/appointments";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { hasModule } from "@/lib/modules";
import { getReminders } from "@/lib/reminders";
import { getServices } from "@/lib/services-actions";
import { getPlaceColors } from "@/lib/agenda-preferences-actions";
import { getAvailability, getBusinessProfile, getReminderSettings } from "@/lib/business-profile-actions";
import { describeReminderSetting } from "@/lib/appointment-reminders";
import { AssistanceBanner } from "@/components/platform/assistance-banner";
import { OnboardingBanner } from "@/components/onboarding/onboarding-banner";
import { RunningDogNotifications } from "@/components/notifications/running-dog-notification";
import { currentOrganization } from "@/lib/organization";
import { redirect } from "next/navigation";
import { ClientDirectoryProvider } from "@/components/search/client-directory-context";
import { AnimeoLogo } from "@/components/brand/animeo-logo";
import { logout } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { DiscardChangesHost } from "@/components/ui/unsaved-changes-warning";
import { composeCabinetAddress } from "@/lib/cabinet-address";

// L'espace dashboard est protégé par connexion et lit des données live en base :
// jamais de mise en cache statique, chaque visite doit refléter l'état réel.
export const dynamic = "force-dynamic";

export const metadata = appMetadata;

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Contrôle "sûr" en complément du contrôle optimiste du proxy : relit
  // l'utilisateur en base et invalide la session si le mot de passe a
  // changé ou si le compte a été désactivé depuis l'émission du cookie.
  const user = await requireUser({ allowUnverified: true });
  // Un compte de plateforme sans cabinet n'a pas d'espace professionnel : sa
  // page est la super-administration.
  if (!user.organizationId && user.platformAdmin) redirect("/plateforme");
  // Numéro RNA pas encore vérifié : un cadre réduit, sans menu ni données de
  // l'espace. La seule page qui s'y affiche est celle de vérification —
  // toute autre renvoie vers elle dès qu'elle lit les données de l'espace
  // (src/lib/auth/dal.ts). Ni barre latérale vers des pages fermées, ni
  // rafraîchissement automatique qui pourrait boucler.
  if (user.verificationGate && !user.assistance) {
    return (
      <CurrentUserProvider user={user}>
        <div className="min-h-screen bg-animeo-bg text-animeo-text">
          <header className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-4 py-5 sm:px-7">
            <AnimeoLogo size="footer" priority />
            <form action={logout}>
              <Button type="submit" variant="secondary">Se déconnecter</Button>
            </form>
          </header>
          <main className="mx-auto max-w-2xl px-4 pb-10 sm:px-7">{children}</main>
        </div>
      </CurrentUserProvider>
    );
  }
  // Une seule lecture pour tout l'espace professionnel : les deux fenêtres
  // de rendez-vous (création, gestion) sont montées ici, et un formulaire de
  // rendez-vous a besoin des prestations réglées, de l'adresse du cabinet et
  // du réglage de rappels. Les charger ici évite qu'ils soient rechargés à
  // chaque ouverture de la fenêtre.
  const appointmentRange = defaultAppointmentRange();
  // Avant la lecture : l'heure annoncée par la copie hors ligne ne promet jamais trop.
  const loadedAt = new Date().toISOString();
  // Pas l'annuaire des clients : il ne quitte le serveur qu'à la demande,
  // quand quelqu'un cherche un client ou ouvre un rendez-vous (RGPD-08,
  // ClientDirectoryProvider).
  const [appointments, reminders, services, businessProfile, reminderSettings, organization, availability, placeColors] = await Promise.all([
    getAppointments(appointmentRange),
    // Rappels clients : un module. Sans lui, ni widget ni cloche n'en parlent.
    hasModule(user.modules, "REMINDERS") ? getReminders() : Promise.resolve([]),
    getServices(),
    getBusinessProfile(),
    getReminderSettings(),
    currentOrganization(),
    // Horaires d'ouverture : la fenêtre de rendez-vous propose les heures libres.
    getAvailability(),
    // Couleurs des lieux choisies par le compte : posées dès le premier affichage.
    getPlaceColors(),
  ]);

  const cabinetAddress = composeCabinetAddress(businessProfile.address, businessProfile.postalCode, businessProfile.city);

  return (
    <CurrentUserProvider user={user}>
      {/* Mêmes clients que le formulaire de rendez-vous : la recherche de
          l'en-tête les classe sur place (chantier C5). */}
      <ClientDirectoryProvider>
      <SidebarProvider>
        <DashboardThemeProvider placeColors={placeColors}>
        {/* Confirmation des actions importantes : voir useConfirm. */}
        <ConfirmProvider>
        <AppointmentsProvider initialAppointments={appointments} initialRange={appointmentRange} services={services}>
          <RemindersProvider initialReminders={reminders}>
            {/* overflow-x-clip : la page elle-même ne défile jamais
                latéralement. Les conteneurs qui en ont besoin (tableaux
                larges, planning, barre d'onglets) gardent leur propre
                défilement horizontal — `clip` plutôt que `hidden` pour ne pas
                créer un conteneur de défilement, ce qui casserait les
                éléments `sticky` (colonne des heures, en-têtes de tableaux).
                Sans cette règle, un seul élément trop large suffisait à faire
                glisser toute l'interface de côté. */}
            {/* Le décalage suit la largeur réelle de la barre latérale, la
                même variable que celle-ci applique : réduire le menu rend
                l'espace au contenu, sans bande vide ni recouvrement, et sans
                qu'aucune page ait à connaître l'existence de la barre.
                `md:` seulement : sous ce seuil la navigation est un tiroir
                posé par-dessus le contenu. */}
            <div data-app-shell className="min-h-screen overflow-x-clip bg-animeo-bg pt-16 text-animeo-text transition-[padding] duration-200 ease-out md:pl-[calc(var(--sidebar-width,260px)+2*var(--layout-gap))] md:pt-[var(--content-top)]">
              {/* « Quitter sans enregistrer ? » : une seule fenêtre pour tous les formulaires. */}
              <DiscardChangesHost />
              {/* Barre du haut pleine largeur, à partir de 768 px (refonte de l'accueil). */}
              <DashboardTopBar />
              <DashboardSidebar showStatistics={hasPermission(user, "VIEW_FINANCES")} />
              {/* data-page-content : dégagement en bas pour la barre du bas et le
                  « + », au doigt (globals.css) ; sinon ils recouvrent la fin.
                  `isolate` : le contenu des pages forme son propre plan.
                  Quels que soient ses z-index (recherche, carte, en-têtes
                  collants), il ne passe jamais au-dessus du menu latéral,
                  de l'en-tête mobile ni de la barre du bas. Les fenêtres
                  superposées sortent de ce plan par OverlayPortal.
                  À partir de md, même dégagement pour les deux boutons
                  flottants quand ils sont affichés (`:has`) : en bas de
                  page, ils recouvraient le coin droit du contenu — « Enregistrer
                  les rappels », les menus « Plus d’actions »… */}
              <main data-page-content className="isolate mx-auto min-h-screen max-w-[1600px] p-4 sm:p-7 lg:p-10 md:pt-2 lg:pt-2 md:pb-7 lg:pb-10 md:has-[~[data-floating-actions]]:pb-48">
                {user.assistance ? (
                  <AssistanceBanner
                    assistedName={`${user.firstName} ${user.lastName}`.trim()}
                    impersonatorName={user.assistance.impersonatorName}
                    reason={user.assistance.reason}
                    expiresAt={user.assistance.expiresAt.toISOString()}
                    readOnly={user.organizationBlocked}
                  />
                ) : null}
                {!organization.onboardedAt && hasPermission(user, "MANAGE_PUBLIC_SETTINGS") ? <OnboardingBanner /> : null}
                {children}
              </main>
              <GlobalAppointmentsManager
                context={{
                  services,
                  cabinetAddress,
                  practiceMode: businessProfile.practiceMode,
                  reminderSummary: describeReminderSetting(reminderSettings),
                  availability,
                }}
              />
              <DashboardFloatingActions />
              <MobileBottomNav />
              <HandheldRuntime />
              <SessionKeeper due={user.sessionRenewalDue} />
              <DayCopyKeeper loadedAt={loadedAt} enabled={offlineDayEnabled()} />
              <DashboardRealtimeRefresh version={appVersion()} releaseId={RELEASE_NOTES[0]?.id ?? null} />
              {/* Nouvelle demande de rendez-vous : le teckel traverse le haut
                  de l'écran. Mêmes données que la cloche, relues par
                  DashboardRealtimeRefresh. */}
              <RunningDogNotifications
                enabled={user.newRequestAnimation}
                requests={appointments
                  .filter((appointment) => appointment.status === "pending")
                  .map((appointment) => ({ kind: "appointment_request" as const, id: appointment.id, clientName: appointment.clientName, animalName: appointment.animalName, date: appointment.date, start: appointment.start }))}
              />
              {/* Un seul montage pour tout le dashboard (PROMPT-NOTIFICATIONS.md §A3) —
                  voir src/lib/notify.ts, jamais importé directement ailleurs. Habillé
                  avec les tokens du projet plutôt que le richColors intégré de Sonner
                  (sa propre palette, pas la nôtre). */}
              <Toaster
                position="top-right"
                closeButton
                toastOptions={{
                  classNames: {
                    toast: "!rounded-2xl !border !shadow-[0_12px_32px_rgb(var(--theme-shadow-rgb)/0.16)] !font-extrabold",
                    success: "!bg-animeo-success !text-white !border-animeo-success",
                    error: "!bg-animeo-error !text-white !border-animeo-error",
                    info: "!bg-animeo-info !text-white !border-animeo-info",
                    closeButton: "!bg-white/20 !border-white/40 !text-white",
                  },
                }}
              />
            </div>
          </RemindersProvider>
        </AppointmentsProvider>
        </ConfirmProvider>
        </DashboardThemeProvider>
      </SidebarProvider>
      </ClientDirectoryProvider>
    </CurrentUserProvider>
  );
}
