"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { useDashboardTheme } from "@/components/theme/dashboard-theme-provider";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { useUnsavedChangesWarning } from "@/components/ui/unsaved-changes-warning";
import { BellRing, Building2, CalendarSync, Car, Clock, Globe, LayoutDashboard, PanelsTopLeft, Palette, Stethoscope, type LucideIcon } from "lucide-react";
import { ProfileSettingsTab } from "@/components/settings/profile-settings-tab";
import { PublicProfileSettingsTab, publicProfileFieldsOf } from "@/components/settings/public-profile-settings-tab";
import type { VerificationStatus } from "@/lib/registration-number";
import { ServicesView } from "@/components/settings/services-view";
import { AvailabilitySettingsTab } from "@/components/settings/availability-settings-tab";
import { ToursSettingsTab } from "@/components/settings/tours-settings-tab";
import { RemindersSettingsTab } from "@/components/settings/reminders-settings-tab";
import { AppearanceSettings, BookingPageSettings, MenuAndHomeSettings } from "@/components/settings/personalization-view";
import { IntegrationsSettingsTab } from "@/components/settings/integrations-settings-tab";
import type { ThemeDraft } from "@/components/settings/theme-colors-panel";
import { initialSettings, type AvailabilitySettings, type ProfileSettings, type ReminderSettings, type ServiceSettings, type SettingsState } from "@/data/settings";
import { updateAvailabilityAction, updateBusinessProfileAction, updateReminderSettingsAction, type BusinessProfileData } from "@/lib/business-profile-actions";
import { hasPermission } from "@/lib/auth/permissions";
import { hasModule, type ModuleKey } from "@/lib/modules";
import type { PublicPageState } from "@/lib/public-page-actions";
import type { PublicProfessional } from "@/data/public-booking";
import { notify } from "@/lib/notify";
import type { Tour, Zone } from "@/data/tours";
import type { GoogleIntegrationState, IcsFeedState } from "@/lib/calendar";
import type { SavedPlaceView, TourPreferencesView } from "@/lib/tour-runs";
import { departurePoint } from "@/lib/practice-mode";

/**
 * Les Paramètres en une colonne de sections, sur un seul niveau, rangées en
 * trois groupes (refonte de décembre 2026, docs/refonte-2026-12/
 * 03-ORGANISATION.md). Chaque réglage est à un seul endroit : la page de
 * réservation se réglait à trois endroits, « Personnalisation » cachait quatre
 * sous-onglets, et les Prestations avaient leur page à part.
 */
type SettingsSection =
  | "cabinet" | "services" | "availability" | "reminders" | "tours"
  | "public" | "booking-page"
  | "appearance" | "navigation" | "integrations";

type SectionEntry = { id: SettingsSection; label: string; icon: LucideIcon; module?: ModuleKey };

const sectionGroups: Array<{ label: string; sections: SectionEntry[] }> = [
  {
    label: "Mon activité",
    sections: [
      { id: "cabinet", label: "Mon cabinet", icon: Building2 },
      { id: "services", label: "Prestations", icon: Stethoscope },
      { id: "availability", label: "Disponibilités", icon: Clock },
      { id: "reminders", label: "Rappels", icon: BellRing },
      { id: "tours", label: "Tournées", icon: Car, module: "TOURS" },
    ],
  },
  {
    label: "Page de réservation",
    sections: [
      { id: "public", label: "Lien et infos publiques", icon: Globe },
      { id: "booking-page", label: "Mise en page", icon: PanelsTopLeft, module: "PUBLIC_PAGE" },
    ],
  },
  {
    label: "Mon logiciel",
    sections: [
      { id: "appearance", label: "Apparence", icon: Palette },
      { id: "navigation", label: "Menu et accueil", icon: LayoutDashboard },
      { id: "integrations", label: "Agenda connecté", icon: CalendarSync, module: "CALENDAR_SYNC" },
    ],
  },
];

/** Anciennes adresses (?tab=…) encore présentes dans des liens et favoris. */
const legacySections: Record<string, SettingsSection> = {
  schedule: "availability",
  customization: "appearance",
};

type SettingsViewProps = {
  verificationStatus: VerificationStatus;
  professionLocked: boolean;
  tours: Tour[];
  zones: Zone[];
  businessProfile: BusinessProfileData;
  availability: AvailabilitySettings;
  reminders: ReminderSettings;
  services: ServiceSettings[];
  google: GoogleIntegrationState;
  icsFeed: IcsFeedState;
  savedPlaces: SavedPlaceView[];
  tourPreferences: TourPreferencesView;
  upcomingGeneratedCounts: Record<string, number>;
  publicPage: PublicPageState;
  // Null tant qu'aucun profil professionnel n'existe : l'éditeur affiche
  // alors un message plutôt qu'un aperçu vide.
  publicProfessional: PublicProfessional | null;
};

const googleOAuthErrorMessages: Record<string, string> = {
  missing_params: "La connexion à Google Agenda a été interrompue. Merci de réessayer.",
  invalid_state: "La demande de connexion a expiré ou n’est plus valide. Merci de réessayer.",
  no_refresh_token: "Google n’a pas autorisé l’accès hors-ligne nécessaire. Merci de réessayer la connexion.",
  exchange_failed: "La connexion à Google Agenda a échoué. Merci de réessayer dans quelques instants.",
  access_denied: "La connexion à Google Agenda a été annulée.",
};

let sessionSettings = initialSettings;

export function SettingsView({ verificationStatus, professionLocked, tours, zones, businessProfile, availability, reminders, services, google, icsFeed, savedPlaces, tourPreferences, upcomingGeneratedCounts, publicPage, publicProfessional }: SettingsViewProps) {
  const currentUser = useCurrentUser();
  // Sections de modules : seulement celles ouvertes à l'espace (src/lib/modules.ts).
  const visibleGroups = sectionGroups
    .map((group) => ({ ...group, sections: group.sections.filter((section) => !section.module || hasModule(currentUser?.modules, section.module)) }))
    .filter((group) => group.sections.length > 0);
  const visibleSections = visibleGroups.flatMap((group) => group.sections);
  const { updateTheme } = useDashboardTheme();
  const canManagePublicSettings = hasPermission(currentUser, "MANAGE_PUBLIC_SETTINGS");
  const router = useRouter();
  const searchParams = useSearchParams();
  // ?tab= : utilisé par le retour du callback Google (integrations) et par
  // les liens qui mènent droit à un réglage précis.
  const [activeTab, setActiveTabState] = useState<SettingsSection>(() => {
    const raw = searchParams.get("tab") ?? "";
    const requested = legacySections[raw] ?? raw;
    return visibleSections.some((section) => section.id === requested) ? (requested as SettingsSection) : "cabinet";
  });
  const activeLabel = visibleSections.find((section) => section.id === activeTab)?.label ?? "";

  // La section choisie s'inscrit dans l'adresse, sans recharger la page : un
  // lien copié ou une actualisation ramène au même endroit.
  function applyActiveTab(next: SettingsSection) {
    setActiveTabState(next);
    window.history.replaceState(null, "", `/dashboard/parametres?tab=${next}`);
  }

  // Changer de section avec des disponibilités non enregistrées : on
  // demande avant de les perdre (audit du 2026-12-07, A18).
  const [availabilityDirty, setAvailabilityDirty] = useState(false);
  const [profileDirty, setProfileDirty] = useState(false);
  const { guard: guardUnsaved } = useUnsavedChangesWarning(availabilityDirty || profileDirty);
  function setActiveTab(next: SettingsSection) {
    if (next === activeTab) return;
    guardUnsaved(() => applyActiveTab(next));
  }

  // Retour du callback OAuth Google (?tab=integrations&connected=google ou
  // &google_error=...) : un seul toast, puis l'URL est nettoyée pour ne pas
  // le réafficher à l'actualisation de la page.
  useEffect(() => {
    const connected = searchParams.get("connected");
    const googleError = searchParams.get("google_error");
    if (!connected && !googleError) return;

    if (connected === "google") notify.success("Google Agenda connecté");
    else if (googleError) notify.error(googleOAuthErrorMessages[googleError] ?? googleOAuthErrorMessages.exchange_failed);

    router.replace("/dashboard/parametres?tab=integrations");
    // searchParams volontairement absent des dépendances : ne doit s'exécuter
    // qu'une fois au chargement initial de ces paramètres, jamais à nouveau
    // après le nettoyage de l'URL ci-dessus (qui modifierait searchParams).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [settings, setSettings] = useState<SettingsState>(() => ({
    ...sessionSettings,
    profile: businessProfile,
    publicColor: businessProfile.publicColor,
    availability,
    reminders,
  }));
  // Valeurs requises par le type BusinessProfileData mais ignorées par
  // updateBusinessProfileAction sur la mise à jour : cabinetAvailable/
  // homeAvailable sont gérés exclusivement par les badges du tableau de
  // bord (updateManualAvailabilityAction) ; latitude/longitude sont
  // recalculées côté serveur à partir de l'adresse, jamais reprises telles
  // quelles depuis ce formulaire.
  const profileMeta: Pick<BusinessProfileData, "cabinetAvailable" | "homeAvailable" | "latitude" | "longitude" | "departureLatitude" | "departureLongitude"> = {
    cabinetAvailable: businessProfile.cabinetAvailable,
    homeAvailable: businessProfile.homeAvailable,
    latitude: businessProfile.latitude,
    longitude: businessProfile.longitude,
    departureLatitude: businessProfile.departureLatitude,
    departureLongitude: businessProfile.departureLongitude,
  };
  // D'où partent les tournées : le cabinet, ou le point de départ privé
  // pour qui n'en a pas.
  const departure = departurePoint(businessProfile);
  const [saving, setSaving] = useState(false);
  const [availabilityConflict, setAvailabilityConflict] = useState<{ value: AvailabilitySettings; message: string; question: string } | null>(null);

  function updateSettings<K extends keyof SettingsState>(key: K, value: SettingsState[K], message = "Modifications enregistrées") {
    setSettings((current) => {
      const next = { ...current, [key]: value };
      sessionSettings = next;
      return next;
    });
    notify.success(message);
  }

  async function saveProfile(profile: ProfileSettings, publicColor: string, message: string) {
    setSaving(true);
    const result = await updateBusinessProfileAction({ ...profile, publicColor, ...profileMeta });
    setSaving(false);

    if (!result.ok) {
      notify.error(result.error);
      return;
    }

    setSettings((current) => {
      const next = { ...current, profile, publicColor };
      sessionSettings = next;
      return next;
    });
    notify.success(message);
    if (result.warning) notify.info(result.warning);
  }

  async function saveTheme(draft: ThemeDraft) {
    updateTheme(draft);
    await saveProfile(settings.profile, draft.primaryColor, "Apparence enregistrée");
  }

  async function saveAvailability(value: AvailabilitySettings, message: string, force = false) {
    setSaving(true);
    const result = force ? await updateAvailabilityAction(value, true) : await updateAvailabilityAction(value);
    setSaving(false);

    // Des rendez-vous tombent hors des nouveaux horaires : la question est
    // posée dans une fenêtre du logiciel, et l'enregistrement attend la réponse.
    if (!result.ok && result.conflicts?.length && !force) {
      const preview = result.conflicts.slice(0, 5).map((conflict) => `- ${conflict.date} ${conflict.start} · ${conflict.animalName} (${conflict.clientName})`).join("\n");
      const more = result.conflicts.length > 5 ? `\n… et ${result.conflicts.length - 5} autre(s).` : "";
      setAvailabilityConflict({ value, message, question: `${result.error}\n\n${preview}${more}` });
      return;
    }

    if (!result.ok) {
      notify.error(result.error);
      return;
    }

    updateSettings("availability", value, message);
  }

  async function saveReminders(value: ReminderSettings) {
    setSaving(true);
    const result = await updateReminderSettingsAction(value);
    setSaving(false);

    if (!result.ok) {
      notify.error(result.error);
      return;
    }

    updateSettings("reminders", value, "Réglages de rappels enregistrés");
  }

  return (
    <>
      {availabilityConflict ? (
        <ConfirmModal
          title="Enregistrer malgré des rendez-vous hors horaires ?"
          message={availabilityConflict.question}
          confirmLabel="Enregistrer quand même"
          destructive={false}
          onConfirm={() => { const { value, message } = availabilityConflict; setAvailabilityConflict(null); void saveAvailability(value, message, true); }}
          onClose={() => setAvailabilityConflict(null)}
        />
      ) : null}
      <PageHeader
        title="Paramètres"
        description="Configurez votre activité, vos disponibilités et votre page publique de réservation."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8">
        {/* Téléphone et tablette : une liste déroulante, groupée comme la
            colonne de l'ordinateur. */}
        <div className="lg:hidden">
          <label htmlFor="settings-section" className="mb-1.5 block text-xs font-extrabold text-animeo-muted">Section</label>
          <select
            id="settings-section"
            value={activeTab}
            onChange={(event) => setActiveTab(event.target.value as SettingsSection)}
            className="h-12 w-full rounded-2xl border border-animeo-border bg-white px-4 text-base font-extrabold text-animeo-dark outline-none focus:border-animeo"
          >
            {visibleGroups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.sections.map((section) => <option key={section.id} value={section.id}>{section.label}</option>)}
              </optgroup>
            ))}
          </select>
        </div>

        <nav aria-label="Sections des paramètres" className="hidden lg:sticky lg:top-[calc(var(--topbar-h)+1.5rem)] lg:block lg:self-start">
          {visibleGroups.map((group) => (
            <div key={group.label} role="group" aria-labelledby={`settings-group-${group.label}`} className="mb-5 last:mb-0">
              <p id={`settings-group-${group.label}`} className="mb-1.5 px-3 text-xs font-bold text-animeo-muted">{group.label}</p>
              <ul className="space-y-0.5">
                {group.sections.map((section) => {
                  const active = section.id === activeTab;
                  const SectionIcon = section.icon;
                  return (
                    <li key={section.id}>
                      <button
                        type="button"
                        onClick={() => setActiveTab(section.id)}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm transition ${
                          active ? "bg-animeo-soft font-semibold text-animeo-dark" : "text-animeo-text hover:bg-animeo-surface hover:text-animeo-dark"
                        }`}
                      >
                        <SectionIcon aria-hidden="true" className={`h-4 w-4 shrink-0 ${active ? "text-animeo" : "text-animeo-muted"}`} strokeWidth={1.75} />
                        <span className="truncate">{section.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <section aria-label={activeLabel} className="min-w-0">
      {activeTab === "cabinet" ? (
        // Chaque formulaire garde son repère stable (data-testid), et
        // n'envoie que ses propres champs : enregistrer l'un ne rétablit pas
        // ce que l'autre vient d'enregistrer.
        <section data-testid="settings-profile">
          <ProfileSettingsTab value={settings.profile} verificationStatus={verificationStatus} professionLocked={professionLocked} saving={saving} canEdit={canManagePublicSettings} onDirtyChange={setProfileDirty} onSave={(value) => saveProfile({ ...value, ...publicProfileFieldsOf(settings.profile) }, settings.publicColor, "Profil enregistré et visible sur votre page publique")} />
        </section>
      ) : null}
      {activeTab === "services" ? (
        <ServicesView initialServices={services} zoneNames={zones.map((zone) => zone.name)} defaultDuration={settings.availability.defaultAppointmentDuration} practiceMode={settings.profile.practiceMode} embedded />
      ) : null}
      {activeTab === "public" ? (
        <section data-testid="settings-public-profile">
          <PublicProfileSettingsTab value={settings.profile} saving={saving} canEdit={canManagePublicSettings} onSave={(value) => saveProfile({ ...settings.profile, ...publicProfileFieldsOf(value) }, settings.publicColor, "Profil public enregistré et visible sur votre page de réservation")} />
        </section>
      ) : null}
      {activeTab === "availability" ? (
        <section data-testid="settings-availability">
          <AvailabilitySettingsTab value={settings.availability} practiceMode={settings.profile.practiceMode} onChange={saveAvailability} onDirtyChange={setAvailabilityDirty} />
        </section>
      ) : null}
      {activeTab === "reminders" ? (
        <section data-testid="settings-reminders">
          <RemindersSettingsTab value={settings.reminders} slug={settings.profile.slug} onSave={saveReminders} />
        </section>
      ) : null}
      {activeTab === "tours" && hasModule(currentUser?.modules, "TOURS") ? <ToursSettingsTab initialTours={tours} initialZones={zones} initialSavedPlaces={savedPlaces} initialPreferences={tourPreferences} departureKnown={departure?.latitude != null} departureLabel={departure?.label ?? "Point de départ"} upcomingGeneratedCounts={upcomingGeneratedCounts} /> : null}
      {activeTab === "appearance" ? (
        <AppearanceSettings profile={settings.profile} saving={saving} canEdit={canManagePublicSettings} onSaveTheme={saveTheme} />
      ) : null}
      {activeTab === "navigation" ? <MenuAndHomeSettings /> : null}
      {activeTab === "booking-page" && hasModule(currentUser?.modules, "PUBLIC_PAGE") ? (
        <BookingPageSettings canEdit={canManagePublicSettings} publicPage={publicPage} publicProfessional={publicProfessional} />
      ) : null}
      {activeTab === "integrations" && hasModule(currentUser?.modules, "CALENDAR_SYNC") ? <IntegrationsSettingsTab google={google} icsFeed={icsFeed} /> : null}
        </section>
      </div>
    </>
  );
}
