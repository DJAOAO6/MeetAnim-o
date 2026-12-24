"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { notify } from "@/lib/notify";
import { attachRequestToClientAction, cancelVisitAction, cancelVisitMemberAction, confirmRequestSlotAction, getAppointmentsInRangeAction, moveVisitAction, saveAppointmentAction, saveAppointmentsBatchAction, updateAppointmentStatusAction, type SaveAppointmentInput, type SaveVisitInput } from "@/lib/appointments-actions";
import type { Appointment, AppointmentMode, AppointmentStatus } from "@/data/appointments";
import type { ServiceSettings } from "@/data/settings";
import { useConfirm } from "@/components/ui/confirm-provider";
import { deNom } from "@/lib/format";

const acceptDayFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/**
  * `appointment` n'est présent qu'en cas de succès : il sert aux appelants
  * qui enchaînent sur le rendez-vous tout juste enregistré — le rattachement
  * à une tournée a besoin de son identifiant, qui n'existe pas avant.
  */
type ActionOutcome = { ok: boolean; error?: string; appointment?: Appointment };

/** Visite multi-animaux enregistrée (chantier C6) : ses rendez-vous, dans l'ordre. */
export type VisitOutcome = { ok: boolean; error?: string; appointments?: Appointment[] };

/** Période de rendez-vous, bornes incluses (YYYY-MM-DD). */
export type AppointmentRange = { from: string; to: string };

type AppointmentsContextValue = {
  /**
   * Rendez-vous chargés — une fenêtre autour d'aujourd'hui, plus ce qui a
   * été demandé depuis (ensureRange). Pas tout l'historique.
   */
  appointments: Appointment[];
  /** Période couverte par `appointments`. */
  loadedRange: AppointmentRange;
  /**
   * S'assure que les rendez-vous de cette période sont chargés, en ne
   * demandant au serveur que ce qui manque. À appeler par tout écran qui
   * sort de la fenêtre de départ.
   */
  ensureRange: (from: string, to: string) => Promise<void>;
  managerOpen: boolean;
  selectedAppointmentId: string | null;
  /** Ouvert sur les seules demandes en attente (« Voir les N demandes » de l'accueil). */
  managerPendingOnly: boolean;
  creatingAppointment: boolean;
  // Pré-remplit la date du formulaire de création avec le jour pertinent
  // pour la vue d'où le clic est parti (jour affiché, jour sélectionné dans
  // le calendrier mois, aujourd'hui/1er janvier en année) — voir
  // AgendaView.smartDefaultDateId. Absent (undefined) quand la création est
  // ouverte sans contexte de date (ex. depuis le gestionnaire global).
  newAppointmentDefaultDate: string | undefined;
  /** Créneau choisi dans la grille de l'agenda — voir AppointmentPrefill. */
  newAppointmentPrefill: AppointmentPrefill | undefined;
  /**
   * Ouvre « Gestion des rendez-vous » (chantier 8, phase 3).
   * - Avec un identifiant : onglet À venir (demande ou rendez-vous à venir)
   *   ou Historique (passé), lieu Tous, recherche vide, fiche ouverte ; la
   *   ligne vient au centre de la liste (sans animation si le système le
   *   demande) et reste entourée tant que la fiche est ouverte ; le bloc
   *   « À traiter » se déplie si la demande est derrière « Voir les N autres ».
   *   Une date lointaine se charge d'abord ; identifiant inconnu : ouverture
   *   normale et « Cette demande n'existe plus. ».
   * - Sans identifiant : ouverture normale ; `pendingOnly` déplie tout le bloc.
   * - `reschedule` : le formulaire pour proposer un autre horaire, directement.
   */
  openManager: (appointmentId?: string, options?: { pendingOnly?: boolean; reschedule?: boolean }) => void;
  /** Demande ouverte directement en « Décaler » (voir openManager). */
  managerRescheduleId: string | null;
  /** Prestations réglées : leur tarif cabinet ou domicile suit le lieu dans chaque formulaire. */
  services: ServiceSettings[];
  openNewAppointment: (defaultDate?: string, prefill?: AppointmentPrefill) => void;
  closeManager: () => void;
  saveAppointment: (input: SaveAppointmentInput) => Promise<ActionOutcome>;
  saveVisit: (input: SaveVisitInput) => Promise<VisitOutcome>;
  /** Visite (chantier C6) : déplacer ou annuler tous ses rendez-vous, ou en annuler un seul. */
  moveVisit: (visitGroupId: string, date: string, start: string, notifyClient: boolean) => Promise<VisitOutcome>;
  cancelVisit: (visitGroupId: string) => Promise<VisitOutcome>;
  cancelVisitMember: (appointmentId: string) => Promise<ActionOutcome>;
  /** Demande à plusieurs horaires (chantier C8) : retenir l'un d'eux. */
  confirmRequestSlot: (appointmentId: string, optionId: string) => Promise<ActionOutcome>;
  updateAppointmentStatus: (appointmentId: string, status: AppointmentStatus) => Promise<ActionOutcome>;
  /**
   * Accepter une demande, avec « Annuler » quelques secondes (audit du
   * 2026-12-07, A12). L'acceptation n'est enregistrée — et l'e-mail au
   * client envoyé — qu'à la fin de ce délai.
   */
  /** Demande confirmée par le praticien, puis acceptée (annulable quelques secondes). Vrai si acceptée. */
  acceptRequest: (appointment: Appointment) => Promise<boolean>;
  /** Rattache la fiche d'une demande à une fiche existante (fusion, option C). */
  attachRequestClient: (appointmentId: string, clientId: string) => Promise<ActionOutcome>;
};

/**
 * Créneau déjà choisi avant d'ouvrir le formulaire.
 *
 * Sert à la sélection dans la grille de l'agenda : une plage tracée à la
 * souris ne doit pas être ressaisie dans le formulaire. Tous les champs sont
 * facultatifs — ouvrir « Nouveau rendez-vous » depuis un bouton n'en fournit
 * aucun, et le formulaire garde alors ses valeurs par défaut.
 */
export type AppointmentPrefill = {
  date?: string;
  start?: string;
  duration?: number;
  mode?: AppointmentMode;
  /** Client déjà choisi (depuis la carte, par exemple). */
  clientId?: string;
  /** Animal déjà choisi : retenu seulement s'il appartient bien au client. */
  animalId?: string;
};

const AppointmentsContext = createContext<AppointmentsContextValue | null>(null);

export function AppointmentsProvider({ children, initialAppointments, initialRange, services }: { children: ReactNode; initialAppointments: Appointment[]; initialRange: AppointmentRange; services: ServiceSettings[] }) {
  const confirm = useConfirm();
  const [appointments, setRawAppointments] = useState<Appointment[]>(initialAppointments);
  // Un rendez-vous renvoyé par une action ne connaît pas la photo de
  // l'animal (animalPhoto absente) : on garde celle déjà connue, tant que
  // c'est le même animal. null (pas de photo) vient du serveur et l'emporte.
  const setAppointments = (update: (current: Appointment[]) => Appointment[]) => {
    setRawAppointments((current) => keepAnimalPhotos(current, update(current)));
  };
  const [loadedRange, setLoadedRange] = useState<AppointmentRange>(initialRange);
  // Ajustement pendant le rendu plutôt que dans un effet (pattern React
  // recommandé pour resynchroniser un état sur une prop qui change) : c'est
  // ce qui permet à une demande de rendez-vous arrivée par la page publique
  // d'apparaître dans la cloche de notifications dès le prochain
  // router.refresh() périodique (voir DashboardRealtimeRefresh), sans
  // rechargement manuel.
  const [syncedInitialAppointments, setSyncedInitialAppointments] = useState(initialAppointments);
  if (initialAppointments !== syncedInitialAppointments) {
    setSyncedInitialAppointments(initialAppointments);
    // Le serveur ne renvoie que la fenêtre de départ : on la remplace, et on
    // garde ce qui a été chargé à la demande en dehors — sinon l'agenda
    // ouvert sur l'an dernier se viderait à chaque rafraîchissement.
    setAppointments((current) => [
      ...current.filter((item) => item.date < initialRange.from || item.date > initialRange.to),
      ...initialAppointments,
    ]);
  }
  const pendingRanges = useRef(new Set<string>());

  async function fetchRange(from: string, to: string) {
    const key = `${from}:${to}`;
    if (pendingRanges.current.has(key)) return;
    pendingRanges.current.add(key);
    try {
      const fetched = await getAppointmentsInRangeAction(from, to);
      setAppointments((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...fetched.filter((item) => !known.has(item.id))];
      });
    } finally {
      pendingRanges.current.delete(key);
    }
  }

  async function ensureRange(from: string, to: string) {
    const missing: Array<[string, string]> = [];
    if (from < loadedRange.from) missing.push([from, shiftDay(loadedRange.from, -1)]);
    if (to > loadedRange.to) missing.push([shiftDay(loadedRange.to, 1), to]);
    if (missing.length === 0) return;
    // La période couverte reste d'un seul tenant, étendue avant le
    // chargement : un second appel pendant ce temps ne redemande rien.
    setLoadedRange((current) => ({ from: from < current.from ? from : current.from, to: to > current.to ? to : current.to }));
    await Promise.all(missing.map(([start, end]) => fetchRange(start, end)));
  }
  const [managerOpen, setManagerOpen] = useState(false);
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<string | null>(null);
  const [managerPendingOnly, setManagerPendingOnly] = useState(false);
  const [managerRescheduleId, setManagerRescheduleId] = useState<string | null>(null);
  const [creatingAppointment, setCreatingAppointment] = useState(false);
  const [newAppointmentDefaultDate, setNewAppointmentDefaultDate] = useState<string | undefined>(undefined);
  const [newAppointmentPrefill, setNewAppointmentPrefill] = useState<AppointmentPrefill | undefined>(undefined);

  function openManager(appointmentId?: string, options?: { pendingOnly?: boolean; reschedule?: boolean }) {
    setSelectedAppointmentId(appointmentId ?? null);
    setManagerRescheduleId(options?.reschedule && appointmentId ? appointmentId : null);
    setManagerPendingOnly(options?.pendingOnly ?? false);
    setCreatingAppointment(false);
    setManagerOpen(true);
  }

  function openNewAppointment(defaultDate?: string, prefill?: AppointmentPrefill) {
    setSelectedAppointmentId(null);
    setCreatingAppointment(true);
    setManagerRescheduleId(null);
    setNewAppointmentDefaultDate(prefill?.date ?? defaultDate);
    setNewAppointmentPrefill(prefill);
    setManagerOpen(true);
  }

  function closeManager() {
    setManagerOpen(false);
    setSelectedAppointmentId(null);
    setManagerRescheduleId(null);
    setCreatingAppointment(false);
    setNewAppointmentDefaultDate(undefined);
    setNewAppointmentPrefill(undefined);
  }

  // Ne notifie jamais elle-même (ni succès ni erreur) : partagée par des
  // appelants aux besoins différents — la modale (GlobalAppointmentsManager)
  // affiche déjà son erreur en ligne (role="alert", un conflit de créneau
  // doit rester dans le formulaire pour en choisir un autre) et toaste son
  // propre succès générique ; le glisser-déposer (week-planner.tsx) toaste
  // un message plus précis (jour/heure exacts). Router la notification ici
  // empêcherait ces deux appelants de personnaliser leur message.
  async function saveAppointment(input: SaveAppointmentInput): Promise<ActionOutcome> {
    const result = await saveAppointmentAction(input);
    if (!result.ok) return { ok: false, error: result.error };

    setAppointments((current) => current.some((item) => item.id === result.appointment.id)
      ? current.map((item) => item.id === result.appointment.id ? result.appointment : item)
      : [...current, result.appointment]);
    setSelectedAppointmentId(result.appointment.id);
    setCreatingAppointment(false);
    return { ok: true, appointment: result.appointment };
  }

  async function saveVisit(input: SaveVisitInput): Promise<VisitOutcome> {
    const result = await saveAppointmentsBatchAction(input);
    if (!result.ok) return { ok: false, error: result.error };
    setAppointments((current) => [...current, ...result.appointments]);
    setSelectedAppointmentId(result.appointments[0]?.id ?? null);
    setCreatingAppointment(false);
    return { ok: true, appointments: result.appointments };
  }

  /** Remplace les rendez-vous renvoyés par le serveur, par identifiant. */
  function replaceAppointments(updated: Appointment[]) {
    const byId = new Map(updated.map((appointment) => [appointment.id, appointment]));
    setAppointments((current) => current.map((item) => byId.get(item.id) ?? item));
  }

  async function moveVisit(visitGroupId: string, date: string, start: string, notifyClient: boolean): Promise<VisitOutcome> {
    const result = await moveVisitAction(visitGroupId, date, start, notifyClient);
    if (!result.ok) return { ok: false, error: result.error };
    replaceAppointments(result.appointments);
    return { ok: true, appointments: result.appointments };
  }

  async function cancelVisit(visitGroupId: string): Promise<VisitOutcome> {
    const result = await cancelVisitAction(visitGroupId);
    if (!result.ok) return { ok: false, error: result.error };
    replaceAppointments(result.appointments);
    return { ok: true, appointments: result.appointments };
  }

  async function cancelVisitMember(appointmentId: string): Promise<ActionOutcome> {
    const result = await cancelVisitMemberAction(appointmentId);
    if (!result.ok) return { ok: false, error: result.error };
    replaceAppointments([result.appointment]);
    return { ok: true, appointment: result.appointment };
  }

  async function attachRequestClient(appointmentId: string, clientId: string): Promise<ActionOutcome> {
    const result = await attachRequestToClientAction(appointmentId, clientId);
    if (!result.ok) return { ok: false, error: result.error };
    replaceAppointments(result.appointments);
    return { ok: true };
  }

  async function confirmRequestSlot(appointmentId: string, optionId: string): Promise<ActionOutcome> {
    const result = await confirmRequestSlotAction(appointmentId, optionId);
    if (!result.ok) return { ok: false, error: result.error };
    replaceAppointments([result.appointment]);
    return { ok: true, appointment: result.appointment };
  }

  // Demandes en cours d'acceptation : un second clic pendant l'envoi ne
  // repart pas.
  const pendingAccepts = useRef(new Set<string>());

  // Recette du 2026-12-15 (QA-02) : l'acceptation s'enregistre tout de suite.
  // Elle attendait auparavant la fin d'un délai « Annuler » dans le
  // navigateur, et un rechargement pendant ce délai la perdait alors que
  // « Demande acceptée » était affiché. La fenêtre de confirmation suffit
  // contre le clic égaré (décision de Loïc).
  async function acceptRequest(appointment: Appointment): Promise<boolean> {
    if (pendingAccepts.current.has(appointment.id)) return false;
    // Une confirmation avant d'accepter, comme pour refuser (lot 2, demande
    // de Loïc) : le client est prévenu, le geste ne doit pas partir d'un
    // clic égaré sur l'agenda.
    const day = acceptDayFormatter.format(new Date(`${appointment.date.slice(0, 10)}T12:00:00`));
    const confirmed = await confirm({
      title: "Accepter cette demande ?",
      message: `${appointment.animalName || "L’animal"} (${appointment.clientName}), le ${day} à ${appointment.start}. Le client recevra la confirmation.`,
      confirmLabel: "Accepter la demande",
      cancelLabel: "Revenir",
    });
    if (!confirmed || pendingAccepts.current.has(appointment.id)) return false;
    pendingAccepts.current.add(appointment.id);
    try {
      const result = await updateAppointmentStatusAction(appointment.id, "confirmed");
      if (!result.ok) {
        notify.error(result.error ?? "La demande n’a pas pu être acceptée.");
        return false;
      }
      setAppointments((current) => current.map((item) => item.id === appointment.id ? result.appointment : item));
      notify.success(`Demande ${deNom(appointment.animalName || appointment.clientName)} acceptée`);
      return true;
    } catch {
      notify.error("La demande n’a pas pu être acceptée. Vérifiez la connexion et réessayez.");
      return false;
    } finally {
      pendingAccepts.current.delete(appointment.id);
    }
  }

  async function updateAppointmentStatus(appointmentId: string, status: AppointmentStatus): Promise<ActionOutcome> {
    const result = await updateAppointmentStatusAction(appointmentId, status);
    if (!result.ok) return { ok: false, error: result.error };

    setAppointments((current) => current.map((item) => item.id === appointmentId ? result.appointment : item));
    return { ok: true };
  }

  const value: AppointmentsContextValue = {
    loadedRange,
    ensureRange,
    appointments,
    managerOpen,
    selectedAppointmentId,
    managerPendingOnly,
    managerRescheduleId,
    services,
    creatingAppointment,
    newAppointmentDefaultDate,
    newAppointmentPrefill,
    openManager,
    openNewAppointment,
    closeManager,
    saveAppointment,
    saveVisit,
    moveVisit,
    cancelVisit,
    cancelVisitMember,
    confirmRequestSlot,
    updateAppointmentStatus,
    acceptRequest,
    attachRequestClient,
  };

  return <AppointmentsContext.Provider value={value}>{children}</AppointmentsContext.Provider>;
}

export function useAppointments() {
  const context = useContext(AppointmentsContext);
  if (!context) throw new Error("useAppointments doit être utilisé dans AppointmentsProvider");
  return context;
}

function shiftDay(dateId: string, days: number): string {
  const date = new Date(`${dateId}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Reporte la photo et la position connues sur les rendez-vous qui reviennent sans (même animal). */
function keepAnimalPhotos(previous: Appointment[], next: Appointment[]): Appointment[] {
  if (!next.some((item) => item.animalPhoto === undefined || item.mapHref === undefined)) return next;
  const known = new Map(previous.map((item) => [item.id, item]));
  let changed = false;
  const result = next.map((item) => {
    if (item.animalPhoto !== undefined && item.mapHref !== undefined) return item;
    const before = known.get(item.id);
    if (!before || before.animalId !== item.animalId || before.clientId !== item.clientId) return item;
    const animalPhoto = item.animalPhoto === undefined ? before.animalPhoto : item.animalPhoto;
    const mapHref = item.mapHref === undefined ? before.mapHref : item.mapHref;
    // La position du client ne vaut que pour la même adresse.
    const clientPoint = item.clientPoint === undefined && before.location === item.location ? before.clientPoint : item.clientPoint;
    if (animalPhoto === item.animalPhoto && mapHref === item.mapHref && clientPoint === item.clientPoint) return item;
    changed = true;
    return { ...item, animalPhoto, mapHref, clientPoint };
  });
  return changed ? result : next;
}
