"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { notify, UNDO_DURATION_MS } from "@/lib/notify";
import { cancelVisitAction, cancelVisitMemberAction, confirmRequestSlotAction, getAppointmentsInRangeAction, moveVisitAction, saveAppointmentAction, saveAppointmentsBatchAction, updateAppointmentStatusAction, type SaveAppointmentInput, type SaveVisitInput } from "@/lib/appointments-actions";
import type { Appointment, AppointmentMode, AppointmentStatus } from "@/data/appointments";
import { useConfirm } from "@/components/ui/confirm-provider";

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
  /** `reschedule` : ouvre directement le formulaire pour proposer un autre horaire (« Décaler… » de l'accueil). */
  openManager: (appointmentId?: string, options?: { pendingOnly?: boolean; reschedule?: boolean }) => void;
  /** Demande ouverte directement en « Décaler » (voir openManager). */
  managerRescheduleId: string | null;
  openNewAppointment: (defaultDate?: string, prefill?: AppointmentPrefill) => void;
  closeManager: () => void;
  saveAppointment: (input: SaveAppointmentInput) => Promise<ActionOutcome>;
  saveVisit: (input: SaveVisitInput) => Promise<VisitOutcome>;
  /** Visite (chantier C6) : déplacer ou annuler tous ses rendez-vous, ou en annuler un seul. */
  moveVisit: (visitGroupId: string, date: string, start: string) => Promise<VisitOutcome>;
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

export function AppointmentsProvider({ children, initialAppointments, initialRange }: { children: ReactNode; initialAppointments: Appointment[]; initialRange: AppointmentRange }) {
  const confirm = useConfirm();
  const [appointments, setAppointments] = useState<Appointment[]>(initialAppointments);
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

  async function moveVisit(visitGroupId: string, date: string, start: string): Promise<VisitOutcome> {
    const result = await moveVisitAction(visitGroupId, date, start);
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

  async function confirmRequestSlot(appointmentId: string, optionId: string): Promise<ActionOutcome> {
    const result = await confirmRequestSlotAction(appointmentId, optionId);
    if (!result.ok) return { ok: false, error: result.error };
    replaceAppointments([result.appointment]);
    return { ok: true, appointment: result.appointment };
  }

  const pendingAccepts = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  async function commitAccept(appointment: Appointment) {
    pendingAccepts.current.delete(appointment.id);
    const result = await updateAppointmentStatusAction(appointment.id, "confirmed");
    if (!result.ok) {
      setAppointments((current) => current.map((item) => item.id === appointment.id ? { ...item, status: "pending" } : item));
      notify.error(result.error ?? "La demande n’a pas pu être acceptée.");
      return;
    }
    setAppointments((current) => current.map((item) => item.id === appointment.id ? result.appointment : item));
  }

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
    setAppointments((current) => current.map((item) => item.id === appointment.id ? { ...item, status: "confirmed" } : item));
    pendingAccepts.current.set(appointment.id, setTimeout(() => { void commitAccept(appointment); }, UNDO_DURATION_MS));
    notify.success(`Demande de ${appointment.animalName || appointment.clientName} acceptée`, {
      action: {
        label: "Annuler",
        onClick: () => {
          const timer = pendingAccepts.current.get(appointment.id);
          if (!timer) return;
          clearTimeout(timer);
          pendingAccepts.current.delete(appointment.id);
          setAppointments((current) => current.map((item) => item.id === appointment.id ? { ...item, status: "pending" } : item));
        },
      },
    });
    return true;
  }

  // En quittant l'espace avant la fin du délai, l'acceptation part tout de
  // suite plutôt que d'être perdue.
  useEffect(() => {
    const accepts = pendingAccepts.current;
    function flush() {
      for (const [id, timer] of accepts) {
        clearTimeout(timer);
        accepts.delete(id);
        void updateAppointmentStatusAction(id, "confirmed");
      }
    }
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, []);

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
