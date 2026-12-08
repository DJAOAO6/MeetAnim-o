"use client";

import type { SlotChoice } from "@/lib/slot-requests";
import { useEffect, useRef, useState } from "react";
import { AnimeoLogo } from "@/components/brand/animeo-logo";
import { BookingHeader } from "@/components/booking/booking-header";
import { BookingProgress } from "@/components/booking/booking-progress";
import { PawCursor } from "@/components/ui/paw-cursor";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { ProfessionalSidebar } from "@/components/booking/sidebar/professional-sidebar";
import { DEFAULT_PUBLIC_PAGE, buttonRadius, fontStacks, type PublicPageConfig } from "@/data/public-page";
import { ConsultationStep } from "@/components/booking/location-service-steps";
import { DetailsStep } from "@/components/booking/details-step";
import { ScheduleStep } from "@/components/booking/schedule-step";
import { BookingSummary, BookingSuccess } from "@/components/booking/summary-steps";
import { submitPublicBookingAction } from "@/lib/appointments-actions";
import { formatBookingDateLabels } from "@/lib/booking-validation";
import type { AnimalInformation, BookingAddress, BookingMode, OwnerInformation, PublicBookingRequest, PublicProfessional } from "@/data/public-booking";

export type BookingScreen = "consultation" | "details" | "schedule" | "summary" | "success";

const emptyAddress: BookingAddress = { address: "", addressExtra: "", postalCode: "", city: "" };
const emptyOwner: OwnerInformation = { firstName: "", lastName: "", phone: "", email: "", ...emptyAddress };
const emptyAnimal: AnimalInformation = { name: "", species: "Chien", breed: "", birthDate: "", birthDateApproximate: false, notes: "" };

// Ordre : service → créneau → coordonnées. Montrer un créneau disponible
// avant de demander les coordonnées réduit la friction avant la première
// preuve de disponibilité réelle (P1 "ordre des étapes contre-productif").
// Contrepartie assumée : l'étape créneau ne connaît plus l'adresse du
// client à ce stade, donc la mise en avant par tournée pour le domicile
// (auparavant dans schedule-step.tsx) n'est plus possible et a été retirée
// — voir le commit dédié.
function progressFor(screen: BookingScreen) {
  if (screen === "consultation") return 1;
  if (screen === "schedule") return 2;
  if (screen === "details") return 3;
  return 4;
}

type PersistedBookingState = {
  screen: BookingScreen;
  mode: BookingMode | null;
  serviceId: string | null;
  address: BookingAddress;
  zoneId: string | null;
  dateId: string | null;
  time: string | null;
  /** Plusieurs horaires proposés (C8). Absents des sessions plus anciennes. */
  multiSlot?: boolean;
  slotChoices?: SlotChoice[];
  owner: OwnerInformation;
  animal: AnimalInformation;
  bookingStartedAt: number;
};

// Préfixée par praticien (plusieurs tunnels publics possibles) et versionnée
// (voir skill vercel-react-best-practices, client-localstorage-schema) : une
// évolution future de PersistedBookingState pourra changer ce suffixe sans
// risquer de relire une structure obsolète.
function storageKeyFor(slug: string) {
  return `animeo:booking:v1:${slug}`;
}

function loadPersistedBooking(slug: string): PersistedBookingState | null {
  try {
    const raw = sessionStorage.getItem(storageKeyFor(slug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedBookingState;
    // Un écran de succès resterait figé et périmé : ne jamais le rouvrir,
    // un rafraîchissement après confirmation doit repartir de zéro.
    if (parsed.screen === "success") return null;
    // Une demande arrêtée au choix de la consultation repart de zéro : en
    // arrivant sur la page, aucune carte n'est cochée (lot 4, demande de
    // Loïc). Au-delà, la saisie est reprise pour ne rien perdre.
    if (parsed.screen === "consultation") return null;
    return parsed;
  } catch {
    // sessionStorage peut lever (navigation privée, quota, désactivé) et le
    // contenu peut être corrompu/d'un ancien format : dans tous les cas, on
    // repart d'un tunnel vierge plutôt que de faire planter la page.
    return null;
  }
}

function savePersistedBooking(slug: string, state: PersistedBookingState) {
  try {
    sessionStorage.setItem(storageKeyFor(slug), JSON.stringify(state));
  } catch {
    // Best-effort : la réservation reste utilisable sans persistance.
  }
}

function clearPersistedBooking(slug: string) {
  try {
    sessionStorage.removeItem(storageKeyFor(slug));
  } catch {
    // Rien à faire de plus : voir savePersistedBooking.
  }
}

/**
 * `page` : configuration composée dans l'éditeur (ordre et visibilité des
 * sections d'information, thème). Absente, la page garde sa présentation
 * d'origine — un profil qui n'a jamais ouvert l'éditeur ne voit rien changer.
 */
export function PublicBookingFlow({ professional, page = DEFAULT_PUBLIC_PAGE }: { professional: PublicProfessional; page?: PublicPageConfig }) {
  const [screen, setScreen] = useState<BookingScreen>("consultation");
  const [mode, setMode] = useState<BookingMode | null>(null);
  // Un changement qui ferait perdre le créneau choisi attend ici sa confirmation.
  const [pendingChange, setPendingChange] = useState<{ kind: "service"; serviceId: string } | { kind: "mode"; mode: BookingMode } | null>(null);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [address, setAddress] = useState<BookingAddress>(emptyAddress);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [dateId, setDateId] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  // « Je suis disponible à plusieurs horaires » (C8) : les horaires proposés,
  // par ordre de préférence. Le premier devient date/heure en quittant l'étape.
  const [multiSlot, setMultiSlot] = useState(false);
  const [slotChoices, setSlotChoices] = useState<SlotChoice[]>([]);
  const [owner, setOwner] = useState<OwnerInformation>(emptyOwner);
  const [animal, setAnimal] = useState<AnimalInformation>(emptyAnimal);
  const [request, setRequest] = useState<PublicBookingRequest | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Signal anti-bot best-effort : un envoi plus rapide que le temps humain
  // plausible pour remplir le tunnel est suspect (voir MIN_FORM_FILL_MS,
  // src/lib/booking-validation.ts). Restauré depuis sessionStorage s'il y a
  // une session en cours (voir l'effet de restauration ci-dessous) : un
  // rafraîchissement en cours de saisie ne doit ni pénaliser un vrai
  // utilisateur (délai remis à zéro) ni offrir un contournement à un bot
  // (il suffirait de rafraîchir juste avant d'envoyer). Jamais réinitialisé
  // par resetBooking() : recommencer une demande ne remet pas le chronomètre
  // à zéro non plus.
  const [bookingStartedAt, setBookingStartedAt] = useState(() => Date.now());
  const focusedScreen = useRef<BookingScreen | null>(null);
  // "unset" tant que la restauration éventuelle depuis sessionStorage n'a pas
  // été tentée : voir l'effet de restauration ci-dessous, qui doit s'exécuter
  // avant que quoi que ce soit ne (re)persiste ou ne touche l'historique.
  const [restored, setRestored] = useState(false);
  const previousScreenRef = useRef<BookingScreen | "unset">("unset");
  const isApplyingPopStateRef = useRef(false);

  // Restaure une session de réservation interrompue (rafraîchissement, appel
  // entrant, notification…) — corrige le P0 "toute la saisie est perdue au
  // rafraîchissement". Ne peut lire sessionStorage que côté client, donc
  // après le montage (le rendu serveur/l'hydratation initiale restent sur
  // l'état vierge par défaut, pour éviter un mismatch d'hydratation) : un
  // très bref retour à l'étape 1 avant le saut vers l'étape restaurée est le
  // compromis attendu de ce pattern.
  useEffect(() => {
    const saved = loadPersistedBooking(professional.slug);
    // queueMicrotask : évite d'appeler setState de façon synchrone au corps
    // de l'effet (même convention que schedule-step.tsx et
    // src/components/clients/client-profile.tsx).
    queueMicrotask(() => {
      if (saved) {
        setScreen(saved.screen);
        setMode(saved.mode);
        setServiceId(saved.serviceId);
        setAddress(saved.address);
        setZoneId(saved.zoneId);
        setDateId(saved.dateId);
        setTime(saved.time);
        setMultiSlot(saved.multiSlot ?? false);
        setSlotChoices(saved.slotChoices ?? []);
        setOwner(saved.owner);
        setAnimal(saved.animal);
        setBookingStartedAt(saved.bookingStartedAt);
      }
      setRestored(true);
    });
  }, [professional.slug]);

  // Persiste l'état courant à chaque changement, une fois la restauration
  // éventuelle effectuée (le garde `restored` évite d'écraser une session
  // tout juste relue avec l'état vierge du tout premier rendu — les deux
  // effets s'exécutent dans le même commit initial, mais les setState de
  // l'effet de restauration ne s'appliquent qu'au rendu suivant). Efface le
  // stockage dès que l'écran de succès est atteint : rien à reprendre après
  // une confirmation.
  useEffect(() => {
    if (!restored) return;
    if (screen === "success") {
      clearPersistedBooking(professional.slug);
      return;
    }
    savePersistedBooking(professional.slug, { screen, mode, serviceId, address, zoneId, dateId, time, multiSlot, slotChoices, owner, animal, bookingStartedAt });
  }, [restored, professional.slug, screen, mode, serviceId, address, zoneId, dateId, time, multiSlot, slotChoices, owner, animal, bookingStartedAt]);

  // Une entrée d'historique par étape (corrige le P0 "le bouton Retour du
  // navigateur quitte la page") : chaque changement d'écran qui ne vient pas
  // lui-même d'un popstate pousse une nouvelle entrée ; le tout premier écran
  // stable (après restauration éventuelle) remplace l'entrée existante au
  // lieu d'en empiler une, pour qu'un Retour navigateur sorte bien du tunnel
  // une fois toutes les étapes dépilées plutôt que de tourner en rond.
  useEffect(() => {
    if (!restored) return;
    if (previousScreenRef.current === "unset") {
      window.history.replaceState({ screen }, "", window.location.href);
    } else if (isApplyingPopStateRef.current) {
      isApplyingPopStateRef.current = false;
    } else if (previousScreenRef.current !== screen) {
      window.history.pushState({ screen }, "", window.location.href);
    }
    previousScreenRef.current = screen;
  }, [restored, screen]);

  useEffect(() => {
    function handlePopState(event: PopStateEvent) {
      const nextScreen = (event.state as { screen?: BookingScreen } | null)?.screen;
      // Absence d'état : on est sorti de la pile que ce tunnel gère —
      // laisser le navigateur poursuivre sa navigation normale.
      if (!nextScreen) return;
      isApplyingPopStateRef.current = true;
      setScreen(nextScreen);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Déplace le focus sur le titre du nouvel écran à chaque changement
  // d'étape (pattern WAI-ARIA "wizard") : sans ça, un utilisateur au
  // clavier/lecteur d'écran garde le focus sur un bouton qui vient de
  // disparaître, et rien ne signale que l'écran a changé. Ignoré au tout
  // premier rendu pour ne pas voler le focus au chargement de la page.
  // Une erreur d'envoi affichée à l'étape 4 n'a plus de sens si l'on change
  // d'écran par un autre chemin (Retour navigateur compris) : elle est
  // effacée au même moment plutôt que de rester affichée hors contexte.
  //
  // Le repère est l'écran déjà vu, pas un simple « premier passage » : en
  // développement, React rejoue chaque effet au montage, et le second passage
  // posait le focus — d'où un cadre autour du titre dès le chargement. La
  // reprise d'une session (`restored`) ne compte pas non plus comme un
  // changement d'étape.
  useEffect(() => {
    if (!restored) return;
    if (focusedScreen.current === null || focusedScreen.current === screen) {
      focusedScreen.current = screen;
      return;
    }
    focusedScreen.current = screen;
    setSubmitError(null);
    document.getElementById("booking-step-heading")?.focus();
  }, [restored, screen]);

  // Va à l'écran précédent via l'historique du navigateur plutôt qu'en
  // appelant setScreen directement : le bouton "Retour" interne et le Retour
  // natif du navigateur empruntent ainsi exactement le même chemin (voir
  // l'écouteur popstate ci-dessus), au lieu de désynchroniser la pile
  // d'historique construite par l'effet précédent.
  function goToPreviousScreen() {
    window.history.back();
  }

  const service = professional.services.find((item) => item.id === serviceId);
  const zone = professional.zones.find((item) => item.id === zoneId);

  /**
   * Secteur déduit du seul code postal, à l'étape « Où ? ».
   *
   * Volontairement plus pauvre que la détection complète de l'étape adresse
   * (qui dispose de la commune et des coordonnées) : ici on n'a que cinq
   * chiffres. Un code postal qui ne correspond à rien ne donne rien, et le
   * parcours continue exactement comme avant.
   */
  const postalCodeZone = mode === "HOME" && address.postalCode.length === 5
    ? professional.zones.find((item) => item.postalCodes.includes(address.postalCode) && item.tourDays.length > 0) ?? null
    : null;

  // Le secteur reconnu pendant le parcours prime sur celui du code postal
  // seul : à l'étape adresse, la détection est plus fine.
  const scheduleZone = (zone?.tourDays.length ? zone : null) ?? postalCodeZone;
  const consultationPrice = service && mode ? (mode === "CABINET" ? service.cabinetPrice : service.homePrice) : 0;
  const travelFee = service && mode === "HOME"
    ? service.travelFeeMode === "fixed" ? service.fixedTravelFee : service.travelFeeMode === "zone" ? (zone ? service.zoneFees[zone.name] ?? 0 : 0) : 0
    : 0;

  // Rappel de chaque étape faite, pour la barre des étapes (lot 4, A27).
  const doneSummaries = [
    service ? [service.name, mode === "CABINET" ? "au cabinet" : mode === "HOME" ? "à domicile" : null, consultationPrice ? `${consultationPrice + travelFee} €` : null].filter(Boolean).join(" · ") : "",
    dateId && time ? `${formatBookingDateLabels(dateId).fullLabel} · ${time}` : "",
    [`${owner.firstName} ${owner.lastName}`.trim(), animal.name.trim()].filter(Boolean).join(" · "),
  ];

  function resetBooking() {
    setMultiSlot(false);
    setScreen("consultation");
    setMode(null);
    setServiceId(null);
    setAddress(emptyAddress);
    setZoneId(null);
    setDateId(null);
    setTime(null);
    setSlotChoices([]);
    setOwner(emptyOwner);
    setAnimal(emptyAnimal);
    setRequest(null);
    setSubmitError(null);
  }

  function changeService(nextServiceId: string, confirmed = false) {
    if (nextServiceId === serviceId) return;
    // La durée dépend de la prestation : un créneau déjà choisi peut ne
    // plus être proposé avec la nouvelle prestation. Ne prévenir que s'il y
    // a réellement quelque chose à perdre (voir changeMode ci-dessous).
    if (dateId && !confirmed) return void setPendingChange({ kind: "service", serviceId: nextServiceId });
    const selectedService = professional.services.find((item) => item.id === nextServiceId);
    setServiceId(nextServiceId);
    setAnimal((current) => ({ ...current, species: selectedService?.animalTypes[0] ?? "Chien" }));
    setMode(null);
    setAddress(emptyAddress);
    setZoneId(null);
    setDateId(null);
    setTime(null);
    setSlotChoices([]);
  }

  function changeMode(nextMode: BookingMode, confirmed = false) {
    if (nextMode === mode) return;
    // La disponibilité dépend du mode (cabinet vs domicile peuvent différer
    // sur un même horaire) : un créneau déjà choisi peut ne plus être
    // proposé sous le nouveau mode. Avertir uniquement quand un choix réel
    // serait perdu, pas à la toute première sélection (P1 "réinitialisations
    // silencieuses" — mais sans ajouter de friction là où rien n'est perdu).
    if (dateId && !confirmed) return void setPendingChange({ kind: "mode", mode: nextMode });
    setMode(nextMode);
    setAddress(emptyAddress);
    setZoneId(null);
    setDateId(null);
    setTime(null);
    setSlotChoices([]);
  }

  function changeAddress(value: BookingAddress) {
    // Une prestation/un mode déjà choisis restent valables quelle que soit
    // l'adresse : la disponibilité des créneaux n'en dépend pas (seul le
    // regroupement par tournée, purement indicatif, peut différer). Ne plus
    // effacer date/heure à chaque frappe dans le champ adresse — c'était le
    // cas jusqu'ici et effaçait un créneau déjà choisi sans aucun rapport
    // avec un changement réel de disponibilité.
    setAddress(value);
    setOwner((current) => ({ ...current, ...value }));
  }

  // Verrou immédiat contre le double envoi (double clic, double appui) :
  // l'état `submitting` ne change qu'au rendu suivant, trop tard pour un
  // second clic rapproché (lot 4, A28).
  const sendingRef = useRef(false);

  async function submitRequest() {
    if (!mode || !service || !dateId || !time) return;
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    const homeLocation = [address.address, address.addressExtra].filter(Boolean).join(" ")
      + (address.postalCode || address.city ? `, ${[address.postalCode, address.city].filter(Boolean).join(" ")}` : "");

    const proposedSlots = multiSlot && slotChoices.length > 1 ? slotChoices : null;
    const result = await submitPublicBookingAction(professional.slug, {
      serviceId: service.id,
      date: dateId,
      start: time,
      slots: proposedSlots ? proposedSlots.map((choice) => ({ date: choice.date, start: choice.time })) : undefined,
      clientName: `${owner.firstName} ${owner.lastName}`.trim(),
      animalName: animal.name,
      mode: mode === "CABINET" ? "cabinet" : "home",
      location: mode === "CABINET" ? "Cabinet" : homeLocation,
      bookingStartedAt,
      postalCode: mode === "HOME" ? address.postalCode || undefined : undefined,
      city: mode === "HOME" ? address.city || undefined : undefined,
      inseeCode: mode === "HOME" ? address.citycode : undefined,
      latitude: mode === "HOME" ? address.latitude : undefined,
      longitude: mode === "HOME" ? address.longitude : undefined,
      notes: animal.notes || "Demande reçue depuis la page publique de réservation.",
      ownerFirstName: owner.firstName || undefined,
      ownerLastName: owner.lastName || undefined,
      ownerPhone: owner.phone || undefined,
      ownerEmail: owner.email || undefined,
      ownerAddress: owner.address || undefined,
      ownerCity: owner.city || undefined,
      animalSpecies: animal.species || undefined,
      animalBreed: animal.breed || undefined,
      animalBirthDate: animal.birthDate || undefined,
      animalBirthDateApproximate: animal.birthDateApproximate,
    });

    setSubmitting(false);
    sendingRef.current = false;

    if (!result.ok) {
      setSubmitError(result.error);
      return;
    }

    const bookingRequest: PublicBookingRequest = {
      id: result.id,
      status: "PENDING",
      professionalSlug: professional.slug,
      mode,
      serviceId: service.id,
      address: mode === "HOME" ? address : undefined,
      zoneId: mode === "HOME" ? zoneId ?? undefined : undefined,
      date: dateId,
      time,
      slots: proposedSlots ?? undefined,
      owner,
      animal,
      consultationPrice,
      travelFee,
      totalPrice: consultationPrice + travelFee,
      createdAt: new Date().toISOString(),
    };
    setRequest(bookingRequest);
    setScreen("success");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Thème publié appliqué en redéfinissant les variables que les composants
  // lisent déjà : aucun composant de la page n'a besoin de connaître
  // l'éditeur, et l'aperçu (public-page-preview.tsx) applique exactement les
  // mêmes variables — d'où la fidélité de ce qu'on y voit.
  const themeStyle = {
    "--theme-primary": page.theme.primaryColor,
    "--theme-primary-hover": page.theme.primaryColor,
    "--theme-brand": page.theme.primaryColor,
    "--theme-accent": page.theme.accentColor,
    "--theme-background": page.theme.backgroundColor,
    "--theme-surface": page.theme.surfaceColor,
    "--theme-surface-alt": page.theme.backgroundColor,
    "--theme-text": page.theme.textColor,
    "--theme-heading": page.theme.textColor,
    "--theme-card-radius": buttonRadius[page.theme.buttonShape],
    fontFamily: fontStacks[page.theme.font],
  } as React.CSSProperties;

  return (
    // data-overlay-root : les fenêtres s'ouvrent ici, sous les couleurs de la
    // page du professionnel, et non dans <body> (voir overlay-portal.tsx).
    <main style={themeStyle} data-overlay-root className="min-h-screen bg-animeo-surface-alt text-animeo-dark">
      {pendingChange ? (
        <ConfirmModal
          title={pendingChange.kind === "service" ? "Changer de prestation ?" : "Changer de mode de consultation ?"}
          message="Le créneau que vous avez choisi sera réinitialisé."
          confirmLabel="Continuer"
          destructive={false}
          onConfirm={() => {
            const change = pendingChange;
            setPendingChange(null);
            if (change.kind === "service") changeService(change.serviceId, true);
            else changeMode(change.mode, true);
          }}
          onClose={() => setPendingChange(null)}
        />
      ) : null}
      {/* Curseur en patte : uniquement si le professionnel l'a activé pour sa
          page. Ses couleurs suivent celles de la page, pour que l'effet reste
          le sien plutôt qu'un ajout plaqué dessus. */}
      {page.theme.pawCursor || page.theme.pawTrail ? (
        <PawCursor
          replaceCursor={page.theme.pawCursor}
          trail={page.theme.pawTrail}
          color={page.theme.pawColor || page.theme.primaryColor}
          strongColor={page.theme.pawColor ? undefined : page.theme.accentColor}
        />
      ) : null}

      <BookingHeader professional={professional} showRegistration={!page.sections.some((section) => section.id === "practical" && section.visible)} />

      {/* Message du praticien, affiché avant le parcours : c'est souvent une
          information qui change la décision du visiteur (fermeture, absence).
          Rien ne s'affiche quand le message est vide. */}
      {professional.availabilityMessage ? (
        <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
          <p role="status" className="rounded-lg border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm font-semibold leading-6 text-animeo-dark">
            {professional.availabilityMessage}
          </p>
        </div>
      ) : null}

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8">
          <div className="min-w-0">
        {screen !== "success" ? <BookingProgress current={progressFor(screen)} done={doneSummaries} onEdit={(step) => setScreen(step === 1 ? "consultation" : step === 2 ? "schedule" : "details")} /> : null}
        <section className="rounded-xl border border-animeo-border bg-white p-4 sm:p-8">
          {screen === "consultation" ? (
            <ConsultationStep
              professional={professional}
              serviceId={serviceId}
              mode={mode}
              onServiceChange={(next) => changeService(next)}
              onModeChange={(next) => changeMode(next)}
              postalCode={address.postalCode}
              onPostalCodeChange={(postalCode) => setAddress((current) => ({ ...current, postalCode }))}
              tourZone={postalCodeZone}
              onNext={() => setScreen("schedule")}
            />
          ) : null}
          {screen === "schedule" && mode && service ? (
            <ScheduleStep
              slug={professional.slug}
              mode={mode}
              service={service}
              dateId={dateId}
              time={time}
              onDateChange={(value) => { setDateId(value); setTime(null); }}
              onTimeChange={setTime}
              allowMultiple={professional.allowMultipleSlots ?? false}
              multiple={multiSlot}
              choices={slotChoices}
              onChoicesChange={setSlotChoices}
              onMultipleChange={(on) => {
                setMultiSlot(on);
                if (on) setSlotChoices(dateId && time ? [{ date: dateId, time }] : []);
                else {
                  // Retour au parcours d'un seul horaire : le premier choix le reste.
                  const first = slotChoices[0];
                  if (first) { setDateId(first.date); setTime(first.time); }
                  setSlotChoices([]);
                }
              }}
              // Au cabinet, le calendrier reste strictement celui d'avant :
              // les tournées n'y changent rien.
              tourWeekdays={mode === "HOME" ? scheduleZone?.tourDays ?? [] : []}
              tourZoneName={scheduleZone?.name ?? null}
              onBack={goToPreviousScreen}
              onNext={() => {
                // Plusieurs horaires : le premier choix porte la demande.
                if (multiSlot && slotChoices[0]) { setDateId(slotChoices[0].date); setTime(slotChoices[0].time); }
                setScreen("details");
              }}
            />
          ) : null}
          {screen === "details" && mode && service && dateId && time ? (
            <DetailsStep
              professional={professional}
              mode={mode}
              service={service}
              dateId={dateId}
              time={time}
              owner={owner}
              onOwnerChange={setOwner}
              address={address}
              onAddressChange={changeAddress}
              zoneId={zoneId}
              onZoneChange={setZoneId}
              onSlotChange={(nextDateId, nextTime) => { setDateId(nextDateId); setTime(nextTime); }}
              choices={multiSlot ? slotChoices : undefined}
              onChoicesChange={(next) => {
                setSlotChoices(next);
                if (next[0]) { setDateId(next[0].date); setTime(next[0].time); }
              }}
              animal={animal}
              onAnimalChange={setAnimal}
              onBack={goToPreviousScreen}
              onNext={() => setScreen("summary")}
            />
          ) : null}
          {screen === "summary" && mode && service && dateId && time ? <BookingSummary professional={professional} mode={mode} service={service} address={address} dateId={dateId} time={time} choices={multiSlot && slotChoices.length > 1 ? slotChoices : undefined} owner={owner} animal={animal} consultationPrice={consultationPrice} travelFee={travelFee} submitting={submitting} submitError={submitError} onBack={goToPreviousScreen} onSubmit={submitRequest} onEdit={(step) => setScreen(step === 1 ? "consultation" : step === 2 ? "schedule" : "details")} /> : null}
          {screen === "success" && request && service ? <BookingSuccess professional={professional} request={request} service={service} onReset={resetBooking} /> : null}
        </section>
          </div>

          <ProfessionalSidebar professional={professional} sections={page.sections} className="mt-6 lg:sticky lg:top-6 lg:mt-0" />
        </div>

        <footer className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 py-6 text-center text-xs font-bold text-animeo-muted">
          <span>Propulsé par</span><AnimeoLogo size="footer" />
        </footer>
      </div>
    </main>
  );
}
