"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { useDashboardTheme } from "@/components/theme/dashboard-theme-provider";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { useUnsavedChangesWarning } from "@/components/ui/unsaved-changes-warning";
import { SettingsFrame, settingsHref, useVisibleSettingsGroups, type SettingsSection, type SettingsTarget } from "@/components/settings/settings-frame";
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
import { hasModule } from "@/lib/modules";
import type { PublicPageState } from "@/lib/public-page-actions";
import type { PublicProfessional } from "@/data/public-booking";
import { notify } from "@/lib/notify";
import type { Tour, Zone } from "@/data/tours";
import type { GoogleIntegrationState, IcsFeedState } from "@/lib/calendar";
import type { SavedPlaceView, TourPreferencesView } from "@/lib/tour-runs";
import { departurePoint } from "@/lib/practice-mode";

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
  const visibleGroups = useVisibleSettingsGroups();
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
  // Mon compte, Administration, Aide : d'autres pages ; la même question
  // avant de quitter une saisie.
  function navigate(target: SettingsTarget) {
    if (target.kind === "section") setActiveTab(target.id);
    else guardUnsaved(() => router.push(settingsHref(target)));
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
      <SettingsFrame active={{ kind: "section", id: activeTab }} label={activeLabel} onNavigate={navigate}>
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
          <PublicProfileSettingsTab value={settings.profile} saving={saving} canEdit={canManagePublicSettings} sectionsInEditor={hasModule(currentUser?.modules, "PUBLIC_PAGE")} onOpenCabinet={() => setActiveTab("cabinet")} onSave={(value) => saveProfile({ ...settings.profile, ...publicProfileFieldsOf(value) }, settings.publicColor, "Profil public enregistré et visible sur votre page de réservation")} />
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
      </SettingsFrame>
    </>
  );
}
