"use client";

import { appointmentLabels } from "@/components/appointments/appointment-labels";
import type { Appointment } from "@/data/appointments";
import { RequestExpiryBadge, RequestSlotChoices, hasSlotOptions } from "@/components/appointments/request-slot-choices";
import { outsideServiceArea, type ServiceArea } from "@/lib/service-area";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Calendar, CalendarPlus, ChevronLeft, ChevronRight, Lock, Plus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAppointments } from "@/components/appointments/appointments-context";
import { AgendaSidePanel } from "@/components/agenda/agenda-side-panel";
import { AgendaHandheldBar } from "@/components/agenda/agenda-handheld-bar";
import { usePeriodSwipe } from "@/components/agenda/use-period-swipe";
import { AgendaFocusBar } from "@/components/agenda/agenda-focus-bar";
import { AgendaViewSwitcher, type AgendaViewMode } from "@/components/agenda/agenda-view-switcher";
import { isSectorVisit } from "@/lib/agenda-aggregation";
import { AgendaFilterBar } from "@/components/agenda/agenda-filter-bar";
import { BlockedSlotModal } from "@/components/agenda/blocked-slot-modal";
import { SlotActionMenu, type SlotAction } from "@/components/agenda/slot-action-menu";
import { ExceptionalOpeningModal } from "@/components/agenda/exceptional-opening-modal";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { availableDurations, formatMinutes, type SelectionBounds, type SlotSelection } from "@/lib/agenda-selection";
import { BlockedSlotPopover } from "@/components/agenda/blocked-slot-popover";
import { DayDetailPanel } from "@/components/agenda/day-detail-panel";
import { matchesFilter, MonthCalendarView, type MonthFilter } from "@/components/agenda/month-calendar-view";
import { WeekPlanner, type CalendarEvent } from "@/components/agenda/week-planner";
import { YearCalendarView, YearSidePanel, YearStatsRibbon } from "@/components/agenda/year-calendar-view";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { SplitButton } from "@/components/ui/split-button";
import { usePageActions } from "@/components/layout/page-actions";
import { Card } from "@/components/ui/card";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import { SidePanel } from "@/components/ui/side-panel";
import { createBlockedSlotAction, deleteBlockedSlotAction, type BlockedSlot } from "@/lib/blocked-slots-actions";
import { updateAvailabilityAction } from "@/lib/business-profile-actions";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { hasPermission } from "@/lib/auth/permissions";
import { notify } from "@/lib/notify";
import { tourRunsOnDate, weekdayLabelFor } from "@/lib/tour-schedule";
import type { AvailabilitySettings, ExceptionalClosure, ExceptionalOpening } from "@/data/settings";
import { getDayAvailability } from "@/lib/availability";
import { singleDayClosuresOver, trimClosure } from "@/lib/availability-editing";
import type { Tour, TourAppointment } from "@/data/tours";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import { AgendaDisplayMenu } from "@/components/agenda/agenda-display-menu";
import { isWeekdayShown, type AgendaDisplay } from "@/lib/agenda-display";
import { useConfirmCancellation } from "@/components/appointments/use-confirm-cancellation";
import { deNom } from "@/lib/format";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

/** Place d'un rendez-vous dans sa visite multi-animaux (chantier C6), s'il en a une. */
function visitPositionOf(appointment: { id: string; date: string; visitGroupId?: string }, all: Array<{ id: string; date: string; start: string; status: string; visitGroupId?: string }>): { index: number; count: number } | undefined {
  if (!appointment.visitGroupId) return undefined;
  const members = all
    .filter((item) => item.visitGroupId === appointment.visitGroupId && item.date === appointment.date && item.status !== "cancelled")
    .sort((a, b) => a.start.localeCompare(b.start));
  return members.length > 1 ? { index: members.findIndex((item) => item.id === appointment.id), count: members.length } : undefined;
}

function getCurrentWeekMonday() {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday, 12);
}

function getWeekDates(offset: number) {
  const monday = getCurrentWeekMonday();
  return Array.from({ length: 7 }, (_, dayIndex) =>
    new Date(monday.getTime() + (offset * 7 + dayIndex) * DAY_IN_MS),
  );
}

/**
 * Horaire à entourer pour un lien `?rdv=` : celui du rendez-vous, ou le
 * premier proposé d'une demande à plusieurs horaires (sa carte seule).
 */
function focusSlotOf(appointment: Appointment): { date: string; start: string; rank?: number; count?: number; eventId: string } {
  if (appointment.status === "pending" && appointment.slotOptions && appointment.slotOptions.length > 1) {
    const first = [...appointment.slotOptions].sort((a, b) => a.rank - b.rank)[0];
    return { date: first.date, start: first.start, rank: first.rank, count: appointment.slotOptions.length, eventId: `${appointment.id}:option-${first.rank}` };
  }
  return { date: appointment.date, start: appointment.start, eventId: appointment.id };
}

/** Décalage en semaines entre la semaine en cours et celle qui contient `date`. */
function weekOffsetOf(date: Date) {
  const day = date.getDay();
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() + (day === 0 ? -6 : 1 - day), 12);
  return Math.round((monday.getTime() - getCurrentWeekMonday().getTime()) / (7 * DAY_IN_MS));
}

/** Date d'un paramètre ?date=AAAA-MM-JJ, ou null s'il est absent ou invalide. */
function parseDateParam(value: string | null): Date | null {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

function getDayDate(offset: number) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
}

function dayOffsetOf(date: Date) {
  return Math.round((date.getTime() - getDayDate(0).getTime()) / DAY_IN_MS);
}

function getMonthDate(offset: number) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + offset, 1, 12);
}

function getYearValue(offset: number) {
  return new Date().getFullYear() + offset;
}

function monthOffsetFor(year: number, monthIndex: number) {
  const now = new Date();
  return (year - now.getFullYear()) * 12 + (monthIndex - now.getMonth());
}

function formatWeekLabel(dates: Date[]) {
  const first = dates[0];
  const last = dates[dates.length - 1];
  // Mois abrégés (« 30 nov. – 6 déc. 2026 ») : la période tient sur la même
  // ligne que les vues et « Nouveau rendez-vous ».
  const monthFormatter = new Intl.DateTimeFormat("fr-FR", { month: "short" });

  if (first.getMonth() === last.getMonth()) {
    return `${first.getDate()} – ${last.getDate()} ${monthFormatter.format(last)} ${last.getFullYear()}`;
  }

  return `${first.getDate()} ${monthFormatter.format(first)} – ${last.getDate()} ${monthFormatter.format(last)} ${last.getFullYear()}`;
}

const dayLabelFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function formatDayLabel(date: Date) {
  const label = dayLabelFormatter.format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const monthLabelFormatter = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });

function formatMonthLabel(date: Date) {
  const label = monthLabelFormatter.format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function dateId(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function minutesBetween(start: string, end: string) {
  const [startHours, startMinutes] = start.split(":").map(Number);
  const [endHours, endMinutes] = end.split(":").map(Number);
  return (endHours * 60 + endMinutes) - (startHours * 60 + startMinutes);
}

type PendingRequest = {
  id: string;
  appointmentId: string;
  /** La demande entière : ses horaires proposés s'y lisent (chantier C8). */
  appointment: Appointment;
  date: string;
  start: string;
  animal: string;
  client: string;
  location: string;
  /** Domicile au-delà du secteur d'intervention : distance arrondie, sinon null. */
  outsideKm: number | null;
};

type AgendaViewProps = {
  availability: AvailabilitySettings;
  tours: Tour[];
  tourAppointments: Record<string, TourAppointment[]>;
  initialBlockedSlots: BlockedSlot[];
  practiceMode: PracticeMode;
  /** Secteur d'intervention : signale les demandes à domicile au-delà. */
  serviceArea: ServiceArea | null;
  /** Affichage enregistré par le compte (ou celui par défaut). */
  initialDisplay: AgendaDisplay;
};

export function AgendaView({ availability: savedAvailability, tours, tourAppointments, initialBlockedSlots, practiceMode, serviceArea, initialDisplay }: AgendaViewProps) {
  // Horaires affichés : ceux du serveur, remplacés aussitôt par ce que
  // l'agenda vient d'enregistrer (ouverture, fermeture), sans attendre de
  // rechargement. Un nouvel envoi du serveur reprend la main.
  const [availabilityState, setAvailabilityState] = useState({ saved: savedAvailability, current: savedAvailability });
  if (availabilityState.saved !== savedAvailability) setAvailabilityState({ saved: savedAvailability, current: savedAvailability });
  const availability = availabilityState.current;
  const setAvailability = (next: AvailabilitySettings) => setAvailabilityState((state) => ({ ...state, current: next }));
  // Réglages d'affichage : appliqués aussitôt, enregistrés seulement sur
  // demande (« Définir comme affichage par défaut »).
  const [display, setDisplay] = useState<AgendaDisplay>(initialDisplay);
  const router = useRouter();
  const { appointments, openManager, openNewAppointment, updateAppointmentStatus, acceptRequest, ensureRange } = useAppointments();
  const confirmCancellation = useConfirmCancellation();
  // Fermer un créneau modifie les horaires : même droit que dans Paramètres.
  const canCloseSlots = hasPermission(useCurrentUser(), "MANAGE_PUBLIC_SETTINGS");
  const [view, setView] = useState<AgendaViewMode>("week");

  useEffect(() => {
    // Sur mobile, la vue Semaine impose un défilement horizontal peu
    // lisible : la vue Jour (déjà pensée pour un écran étroit) démarre par
    // défaut. Vérifié une seule fois au montage (après le premier rendu,
    // pour ne pas provoquer de désaccord d'hydratation) et ne doit jamais
    // écraser un choix de vue fait ensuite par l'utilisateur.
    const frame = requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 767px)").matches) setView("day");
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // ?date= : semaine et jour qui contiennent cette date, au premier rendu
  // comme à chaque nouveau lien (raccourci « Voir dans l'agenda » alors que
  // l'agenda est déjà ouvert) — ajusté pendant le rendu, sans effet.
  const searchParams = useSearchParams();
  const dateParam = searchParams.get("date");
  const openRequestsParam = searchParams.get("demandes") === "1";
  const requestedDate = parseDateParam(dateParam);
  const [weekOffset, setWeekOffset] = useState(() => (requestedDate ? weekOffsetOf(requestedDate) : 0));
  const [dayOffset, setDayOffset] = useState(() => (requestedDate ? dayOffsetOf(requestedDate) : 0));
  const [appliedDateParam, setAppliedDateParam] = useState(dateParam);
  if (dateParam !== appliedDateParam) {
    setAppliedDateParam(dateParam);
    if (requestedDate) {
      setWeekOffset(weekOffsetOf(requestedDate));
      setDayOffset(dayOffsetOf(requestedDate));
      if (view !== "day") setView("week");
    }
  }

  // ?rdv= : « Voir sur l'agenda » depuis Gestion des rendez-vous (chantier 8,
  // phase 4). L'agenda se place sur la semaine (le jour sur téléphone) du
  // rendez-vous, entouré tant que la barre du haut est là ; elle part dès
  // qu'on change de période ou de vue, ou qu'on choisit un autre rendez-vous.
  const rdvParam = searchParams.get("rdv");
  const rdvAppointment = rdvParam ? appointments.find((item) => item.id === rdvParam) : undefined;
  const rdvSlot = rdvAppointment ? focusSlotOf(rdvAppointment) : null;
  const [placedRdv, setPlacedRdv] = useState<string | null>(null);
  if (rdvParam !== placedRdv && (rdvSlot || !rdvParam)) {
    setPlacedRdv(rdvParam);
    if (rdvSlot) {
      const slotDate = new Date(`${rdvSlot.date}T12:00:00`);
      setWeekOffset(weekOffsetOf(slotDate));
      setDayOffset(dayOffsetOf(slotDate));
      if (view !== "day") setView("week");
    }
  }
  // Pas encore chargé (date lointaine) : tout l'historique est demandé une
  // fois ; toujours absent ensuite, le rendez-vous n'existe plus.
  const rdvFound = Boolean(rdvAppointment);
  const [rdvLookedUp, setRdvLookedUp] = useState<string | null>(null);
  useEffect(() => {
    if (!rdvParam || rdvFound) return;
    let live = true;
    void ensureRange("2000-01-01", "2100-12-31").then(() => { if (live) setRdvLookedUp(rdvParam); });
    return () => { live = false; };
  }, [ensureRange, rdvParam, rdvFound]);
  const rdvMissing = Boolean(rdvParam) && !rdvFound && rdvLookedUp === rdvParam;
  function leaveRdv() {
    if (!rdvParam) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete("rdv");
    const query = params.toString();
    router.replace(query ? `/dashboard/agenda?${query}` : "/dashboard/agenda", { scroll: false });
  }
  const reportMissingRdv = useEffectEvent(() => {
    notify.info("Ce rendez-vous n’existe plus.");
    leaveRdv();
  });
  useEffect(() => {
    if (rdvMissing) reportMissingRdv();
  }, [rdvMissing]);

  const [monthOffset, setMonthOffset] = useState(0);
  const [yearOffset, setYearOffset] = useState(0);
  const [filter, setFilter] = useState<MonthFilter>("all");
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>(initialBlockedSlots);
  const [blockedSlotModalDate, setBlockedSlotModalDate] = useState<string | null>(null);
  const [selectedBlockedSlot, setSelectedBlockedSlot] = useState<{ slot: BlockedSlot; anchorRect: DOMRect } | null>(null);
  /**
   * Créneau libre choisi dans la grille.
   *
   * `pointerType` décide de la présentation : menu flottant à la souris,
   * feuille ancrée en bas au doigt. C'est la capacité du périphérique qui
   * tranche, pas la largeur de l'écran — une tablette branchée à une souris
   * mérite le menu, un grand téléphone mérite la feuille (§22).
   *
   * `bounds` voyage avec la sélection : les durées proposées sur téléphone
   * doivent connaître le rendez-vous suivant, sinon elles proposeraient deux
   * heures là où il n'y en a qu'une de libre.
   */
  const [slotSelection, setSlotSelection] = useState<{
    selection: SlotSelection;
    date: Date;
    anchorRect: DOMRect;
    closed: boolean;
    pointerType: string;
    bounds: SelectionBounds;
  } | null>(null);
  // Création demandée sur une période fermée : confirmée avant d'ouvrir le
  // formulaire, jamais par une boîte de dialogue du navigateur.
  const [confirmingClosedSlot, setConfirmingClosedSlot] = useState<{ date: string; start: string; duration: number } | null>(null);
  const [openingRequest, setOpeningRequest] = useState<{ date: string; dateLabel: string; start: string; end: string; closedModes: { cabinet: boolean; home: boolean }; closuresUnder: ExceptionalClosure[] } | null>(null);
  const weekDates = useMemo(() => getWeekDates(weekOffset), [weekOffset]);
  // Samedi et dimanche masqués : les colonnes restantes se partagent la largeur.
  // Mis en cache sur ce qui décide des jours affichés, et sur rien d'autre :
  // changer l'intervalle ou la densité ne recalcule aucune donnée ci-dessous.
  const { showSaturday, showSunday } = display;
  const activeDates = useMemo(
    () => (view === "day" ? [getDayDate(dayOffset)] : weekDates.filter((date) => isWeekdayShown(date.getDay(), { showSaturday, showSunday }))),
    [view, dayOffset, weekDates, showSaturday, showSunday],
  );
  const monthDate = getMonthDate(monthOffset);
  const yearValue = getYearValue(yearOffset);
  // Jour et Semaine partagent la même grille horaire.
  const isGridView = view === "day" || view === "week";

  // L'espace pro ne charge d'office qu'une fenêtre autour d'aujourd'hui :
  // la période affichée est demandée dès qu'elle en sort (l'an dernier, la
  // vue année…). Le mois est élargi d'une semaine de chaque côté, pour les
  // jours débordants de la grille.
  const visibleFrom = view === "year" ? `${yearValue}-01-01`
    : view === "month" ? dateId(new Date(monthDate.getFullYear(), monthDate.getMonth(), -6, 12))
    : dateId(activeDates[0]);
  const visibleTo = view === "year" ? `${yearValue}-12-31`
    : view === "month" ? dateId(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 7, 12))
    : dateId(activeDates[activeDates.length - 1]);
  useEffect(() => {
    void ensureRange(visibleFrom, visibleTo);
  }, [ensureRange, visibleFrom, visibleTo]);

  const appointmentEvents: CalendarEvent[] = useMemo(() => appointments
    .filter((appointment) => appointment.status !== "cancelled")
    // Demande à plusieurs horaires (C8) : un bloc provisoire par horaire
    // proposé, à la place du rendez-vous lui-même.
    .flatMap((appointment) => (appointment.status === "pending" && appointment.slotOptions && appointment.slotOptions.length > 1
      ? appointment.slotOptions.map((option) => ({ appointment, date: option.date, start: option.start, option: { rank: option.rank, count: appointment.slotOptions!.length } }))
      : [{ appointment, date: appointment.date, start: appointment.start, option: undefined as { rank: number; count: number } | undefined }]))
    .map((entry) => ({ ...entry, day: activeDates.findIndex((date) => dateId(date) === entry.date) }))
    .filter(({ day }) => day >= 0)
    .map(({ appointment, day, start, option }) => ({
      id: option ? `${appointment.id}:option-${option.rank}` : appointment.id,
      appointmentId: appointment.id,
      day,
      start,
      option,
      duration: appointment.duration,
      kind: appointment.status === "pending" ? "pending" : appointment.mode === "cabinet" ? "cabinet" : "domicile",
      sector: isSectorVisit(appointment),
      animal: appointment.animalName,
      species: appointment.animalSpecies ?? undefined,
      client: appointment.clientName,
      location: appointment.mode === "cabinet" ? "Cabinet" : `Domicile · ${appointment.location}`,
      city: appointment.city ?? undefined,
      visit: visitPositionOf(appointment, appointments),
    })), [appointments, activeDates]);
  // Indépendant de activeDates/view : une demande en attente doit rester
  // visible même quand la période actuellement affichée dans le planning ne
  // la contient pas (AUDIT_COMPLET.md P1-9 — corrige le fait que le panneau
  // se limitait auparavant à la période affichée).
  const pendingRequests: PendingRequest[] = appointments
    .filter((appointment) => appointment.status === "pending")
    .map((appointment) => ({
      id: appointment.id,
      appointmentId: appointment.id,
      appointment,
      date: appointment.date,
      start: appointment.start,
      animal: appointment.animalName,
      client: appointment.clientName,
      location: appointment.mode === "cabinet" ? "Cabinet" : `Domicile · ${appointment.location}`,
      // Calculé à l'affichage, depuis l'adresse localisée de la demande.
      // Pris pendant une intervention de secteur : le déplacement est prévu.
      outsideKm: appointment.mode === "home" && !appointment.interventionId && appointment.latitude != null && appointment.longitude != null
        ? outsideServiceArea(serviceArea, { lat: appointment.latitude, lng: appointment.longitude })
        : null,
    }))
    .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));

  const filteredAppointmentEvents = useMemo(
    () => appointmentEvents.filter((event) => matchesFilter(filter, event)),
    [appointmentEvents, filter],
  );

  const tourEvents: CalendarEvent[] = useMemo(() => activeDates.flatMap((date, day) => {
    const activeTours = tours.filter((tour) => tour.status === "Active");
    const id = dateId(date);
    const weekday = weekdayLabelFor(date);
    return activeTours
      .filter((tour) => tourRunsOnDate(tour, id, weekday) && !(tour.intervention?.recurrenceUntil && id > tour.intervention.recurrenceUntil))
      .map((tour) => ({
        id: `tour-${tour.id}-${id}`,
        tourId: tour.id,
        day,
        start: tour.startTime,
        duration: Math.max(minutesBetween(tour.startTime, tour.endTime), 30),
        kind: "tournee" as const,
        title: tour.name,
        location: tour.intervention
          ? `${tour.startTime.replace(":", "h")} – ${tour.endTime.replace(":", "h")}${tour.intervention.exclusive ? " · secteur exclusif" : ""}${tour.intervention.published ? "" : " · non publiée"}`
          : `${tour.appointmentCount} rendez-vous`,
      }));
  }), [tours, activeDates]);
  const filteredTourEvents = useMemo(
    () => tourEvents.filter((event) => matchesFilter(filter, event)),
    [tourEvents, filter],
  );

  const blockedEvents: CalendarEvent[] = useMemo(() => activeDates.flatMap((date, day) => {
    const id = dateId(date);
    return blockedSlots
      .filter((slot) => slot.date === id)
      .map((slot) => ({
        id: `blocked-${slot.id}`,
        blockedSlotId: slot.id,
        day,
        start: slot.startTime,
        duration: Math.max(minutesBetween(slot.startTime, slot.endTime), 15),
        kind: "unavailable" as const,
        title: slot.reason || "Indisponible",
        location: "Créneau bloqué",
      }));
  }), [blockedSlots, activeDates]);

  // Jour proposé par défaut pour "Nouveau rendez-vous"/"Bloquer un créneau",
  // selon la vue active : le jour affiché en Jour, le lundi de la semaine
  // affichée en Semaine, le jour sélectionné (sinon le 1er) en Mois,
  // aujourd'hui si l'année affichée est l'année courante sinon le 1er
  // janvier en Année.
  function smartDefaultDateId(): string {
    if (isGridView) {
      // Semaine en cours : aujourd'hui, pas le lundi déjà passé. Une autre
      // semaine : son premier jour affiché.
      const todayId = dateId(new Date());
      return activeDates.some((date) => dateId(date) === todayId) ? todayId : dateId(activeDates[0]);
    }
    if (view === "month") return dateId(selectedDay ?? monthDate);
    const today = new Date();
    return yearValue === today.getFullYear() ? dateId(today) : dateId(new Date(yearValue, 0, 1, 12));
  }

  function openBlockSlotModal() {
    setBlockedSlotModalDate(smartDefaultDateId());
  }

  /**
   * Créneau tracé dans la grille : on ne fait que le retenir. Rien n'est
   * enregistré tant qu'une action n'a pas été choisie — c'est ce qui permet
   * de tracer, changer d'avis, retracer, sans qu'aucune requête ne parte.
   */
  function handleSelectSlot(selection: SlotSelection, date: Date, anchorRect: DOMRect, closed: boolean, pointerType: string, bounds: SelectionBounds) {
    setSlotSelection({ selection, date, anchorRect, closed, pointerType, bounds });
  }

  /** Durée ajustée depuis la feuille mobile, sans rouvrir le menu. */
  function adjustSlotDuration(minutes: number) {
    setSlotSelection((current) => current && ({
      ...current,
      selection: { ...current.selection, endMinutes: current.selection.startMinutes + minutes },
    }));
  }

  async function handleSlotAction(action: SlotAction) {
    if (!slotSelection) return;
    const { selection, date, closed } = slotSelection;
    const duration = selection.endMinutes - selection.startMinutes;
    const day = dateId(date);
    const start = formatMinutes(selection.startMinutes);
    setSlotSelection(null);

    if (action === "create" || action === "more") {
      // Une zone fermée n'interdit pas au professionnel de poser lui-même un
      // rendez-vous : elle l'avertit, et ne change pas les horaires publics.
      if (closed) { setConfirmingClosedSlot({ date: day, start, duration }); return; }
      openNewAppointment(day, { date: day, start, duration });
      return;
    }

    if (action === "block") {
      const result = await saveBlockedSlot({ date: day, startTime: start, endTime: formatMinutes(selection.endMinutes) });
      if (!result.ok) notify.error(result.error ?? "Une erreur est survenue.");
      return;
    }

    if (action === "editHours") {
      router.push("/dashboard/parametres?tab=availability");
      return;
    }

    if (action === "unavailable") {
      // « Indisponible / Fermé » : une fermeture exceptionnelle, la même que
      // celle des Disponibilités — le créneau n'est plus proposé, ni au
      // cabinet ni à domicile, et apparaît fermé dans l'agenda.
      const closure = {
        id: `closure-${Date.now()}`,
        date: day,
        start,
        end: formatMinutes(selection.endMinutes),
        scope: "Tout fermer" as const,
        reason: "Indisponible",
      };
      // `force` : la sélection s'arrête toujours au premier rendez-vous
      // rencontré, la fermeture n'en recouvre donc aucun. Le contrôle général
      // des horaires signalerait sinon des rendez-vous déjà hors horaires,
      // sans rapport avec ce créneau, et bloquerait la fermeture.
      const next = { ...availability, closures: [...availability.closures, closure] };
      const result = await updateAvailabilityAction(next, true);
      if (!result.ok) { notify.error(result.error); return; }
      setAvailability(next);
      notify.success(`Indisponible de ${start} à ${closure.end} : le créneau n’est plus proposé à la réservation.`);
      router.refresh();
      return;
    }

    // « Ouvrir exceptionnellement » : la fenêtre part de la sélection, avec
    // le mode fermé à cet endroit présélectionné.
    const end = formatMinutes(selection.endMinutes);
    const { intervals } = getDayAvailability(date, availability);
    const openAt = (mode: "cabinet" | "home") => intervals[mode].some(([from, to]) => selection.startMinutes >= from && selection.startMinutes < to);
    setOpeningRequest({
      date: day,
      dateLabel: formatDayLabel(date),
      start,
      end,
      closedModes: { cabinet: hasCabinet(practiceMode) && !openAt("cabinet"), home: visitsHomes(practiceMode) && !openAt("home") },
      closuresUnder: singleDayClosuresOver(availability.closures, day, start, end),
    });
  }

  /** Enregistre de nouveaux horaires depuis l'agenda ; null si tout va bien. */
  async function saveAvailabilityFromAgenda(next: AvailabilitySettings, message: string): Promise<string | null> {
    // `force` : ouvrir ne peut sortir aucun rendez-vous des horaires ; le
    // contrôle général signalerait sinon des rendez-vous déjà hors horaires,
    // sans rapport avec ce créneau.
    const result = await updateAvailabilityAction(next, true);
    if (!result.ok) return result.error;
    setAvailability(next);
    setOpeningRequest(null);
    notify.success(message);
    return null;
  }

  function openExceptionally(opening: ExceptionalOpening) {
    return saveAvailabilityFromAgenda(
      { ...availability, openings: [...availability.openings, opening] },
      `Ouvert exceptionnellement de ${opening.start} à ${opening.end} : le créneau est proposé à la réservation.`,
    );
  }

  function reopenClosures(how: "trim" | "remove") {
    if (!openingRequest) return Promise.resolve(null);
    const { start, end, closuresUnder } = openingRequest;
    const under = new Set(closuresUnder.map((closure) => closure.id));
    const closures = availability.closures.flatMap((closure) => (!under.has(closure.id) ? [closure] : how === "trim" ? trimClosure(closure, start, end) : []));
    return saveAvailabilityFromAgenda(
      { ...availability, closures },
      how === "trim" ? `Rouvert de ${start} à ${end}.` : "Fermeture retirée.",
    );
  }

  async function saveBlockedSlot(input: Parameters<typeof createBlockedSlotAction>[0]) {
    const result = await createBlockedSlotAction(input);
    if (!result.ok) return { ok: false, error: result.error };
    setBlockedSlots((current) => [...current, result.slot]);
    notify.success(`Créneau bloqué le ${formatDayLabel(new Date(`${result.slot.date}T12:00:00`)).toLocaleLowerCase("fr-FR")} de ${result.slot.startTime} à ${result.slot.endTime}.`);
    return { ok: true };
  }

  async function unblockSlot(id: string) {
    const result = await deleteBlockedSlotAction(id);
    if (!result.ok) return { ok: false, error: result.error };
    setBlockedSlots((current) => current.filter((slot) => slot.id !== id));
    notify.success("Le créneau a été débloqué.");
    return { ok: true };
  }

  // Unification des tournées, phase 3 : plus de fenêtre de détail montée
  // depuis l'agenda (TourExecution, retiré) — un simple lien vers l'écran de
  // journée unifié, qui reste la seule vue/le seul point de suppression
  // d'une tournée désormais.
  function handleSelectTour(tourId: string) {
    // Tout déplacement s'ouvre sur la page des secteurs : l'ancien écran
    // des tournées n'est plus proposé (décision du 2026-12-19).
    void tourId;
    if (!canCloseSlots) {
      notify.info("Les secteurs d’intervention sont gérés par le titulaire du compte.");
      return;
    }
    router.push("/dashboard/secteurs");
  }

  function handleSelectBlockedSlot(id: string, anchorRect: DOMRect) {
    const slot = blockedSlots.find((item) => item.id === id);
    if (slot) setSelectedBlockedSlot({ slot, anchorRect });
  }

  function goToPrevious() {
    leaveRdv();
    if (view === "day") setDayOffset((current) => current - 1);
    else if (view === "week") setWeekOffset((current) => current - 1);
    else if (view === "month") { setMonthOffset((current) => current - 1); setSelectedDay(null); }
    else setYearOffset((current) => current - 1);
  }

  function goToNext() {
    leaveRdv();
    if (view === "day") setDayOffset((current) => current + 1);
    else if (view === "week") setWeekOffset((current) => current + 1);
    else if (view === "month") { setMonthOffset((current) => current + 1); setSelectedDay(null); }
    else setYearOffset((current) => current + 1);
  }

  function goToToday() {
    leaveRdv();
    if (view === "day") setDayOffset(0);
    else if (view === "week") setWeekOffset(0);
    else if (view === "month") { setMonthOffset(0); setSelectedDay(null); }
    else setYearOffset(0);
  }

  /** Au doigt : l'heure en cours, seulement si elle est hors de l'écran. */
  function showCurrentTime() {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const line = document.querySelector<HTMLElement>("[data-now-line]");
      if (!line || !window.matchMedia("(max-width: 767.98px), (pointer: coarse)").matches) return;
      const { top } = line.getBoundingClientRect();
      if (top > 180 && top < window.innerHeight - 180) return;
      line.scrollIntoView({ block: "center", behavior: "instant" });
    }));
  }
  const showCurrentTimeOnOpen = useEffectEvent(() => { if (!dateParam && !rdvParam && !openRequestsParam) showCurrentTime(); });
  useEffect(() => {
    // Après le passage en vue Jour, et le premier relevé de l'heure.
    const timer = window.setTimeout(() => showCurrentTimeOnOpen(), 120);
    return () => window.clearTimeout(timer);
  }, []);

  /** Un jour choisi dans le calendrier du mois : la vue reste, elle change de période. */
  function pickDate(date: Date) {
    leaveRdv();
    if (view === "day") setDayOffset(dayOffsetOf(date));
    else if (view === "week") setWeekOffset(weekOffsetOf(date));
    else { setMonthOffset(monthOffsetFor(date.getFullYear(), date.getMonth())); setSelectedDay(null); }
  }

  const swipePeriod = (delta: 1 | -1) => (delta === 1 ? goToNext() : goToPrevious());
  const calendarRef = useRef<HTMLDivElement>(null);
  const startCalendarSwipe = usePeriodSwipe(calendarRef, swipePeriod);

  function handleViewChange(nextView: AgendaViewMode) {
    leaveRdv();
    setView(nextView);
    setSelectedDay(null);
    // Au doigt : le mois se lit depuis le haut, la journée près de maintenant.
    if (window.matchMedia("(max-width: 767.98px), (pointer: coarse)").matches) {
      window.scrollTo({ top: 0, behavior: "instant" });
      if (nextView === "day" || nextView === "week") showCurrentTime();
    }
  }

  // « Voir sur l'agenda » depuis le panneau des demandes (lot 2, demande de
  // Loïc) : l'agenda se place sur la date et entoure le créneau quelques
  // secondes, le temps de le repérer.
  const [highlightedAppointmentId, setHighlightedAppointmentId] = useState<string | null>(null);
  useEffect(() => {
    if (!highlightedAppointmentId) return;
    const timer = window.setTimeout(() => setHighlightedAppointmentId(null), 8000);
    return () => window.clearTimeout(timer);
  }, [highlightedAppointmentId]);

  function showOnAgenda(request: PendingRequest) {
    leaveRdv();
    const date = new Date(`${request.date}T12:00:00`);
    if (view === "day") setDayOffset(dayOffsetOf(date));
    else { setWeekOffset(weekOffsetOf(date)); if (view !== "week") setView("week"); }
    setHighlightedAppointmentId(request.appointmentId);
  }

  function jumpToDay(date: Date) {
    leaveRdv();
    setDayOffset(dayOffsetOf(date));
    setView("day");
  }

  /**
   * Appui sur un jour du mois. Sur ordinateur, son détail s'affiche à côté ;
   * en dessous de 1280 px il tomberait sous le calendrier, hors de l'écran :
   * on ouvre la journée (demande de Loïc, 2026-12-21).
   */
  function selectMonthDay(date: Date) {
    if (!window.matchMedia("(max-width: 1279px), (pointer: coarse)").matches) { setSelectedDay(date); return; }
    setSelectedDay(null);
    jumpToDay(date);
    window.scrollTo({ top: 0 });
  }

  function jumpToMonth(monthIndex: number) {
    setMonthOffset(monthOffsetFor(yearValue, monthIndex));
    setSelectedDay(null);
    setView("month");
  }

  async function handlePendingAction(action: string, event: CalendarEvent | PendingRequest) {
    if (!event.appointmentId) return;
    if (action === "Décalage demandé") {
      openManager(event.appointmentId);
      notify.info(`Modifiez la date ou l’heure du rendez-vous ${deNom(event.animal ?? "l’animal")}.`);
      return;
    }
    const appointment = appointments.find((item) => item.id === event.appointmentId);
    if (action === "Accepté" && appointment) {
      await acceptRequest(appointment);
      return;
    }
    if (appointment && !(await confirmCancellation(appointment))) return;
    const result = await updateAppointmentStatus(event.appointmentId, action === "Accepté" ? "confirmed" : "cancelled");
    if (!result.ok) {
      notify.error(result.error ?? "Une erreur est survenue.");
      return;
    }
    // Pas de toast de succès ici : le statut change visiblement dans la
    // liste des demandes en attente (la carte en disparaît), un toast
    // ferait doublon avec ce qui est déjà visible à l'écran.
  }

  // Le « + » flottant du téléphone demande un ajout : le jour proposé et la
  // fenêtre de blocage sont ceux de l'agenda, donc c'est lui qui agit.
  usePageActions([
    { id: "appointment", label: "Nouveau rendez-vous", run: () => openNewAppointment(smartDefaultDateId()) },
    { id: "block-slot", label: "Bloquer un créneau", icon: <Lock aria-hidden="true" className="h-[22px] w-[22px]" />, run: openBlockSlotModal },
  ]);

  // Extrait en variable (plutôt que rendu directement dans le JSX ci-dessous)
  // car sa position change selon la vue : juste au-dessus du planning en
  // Jour/Semaine (les demandes en attente passent avant), toujours en tête
  // en Mois/Année.
  const toolbarCard = (
      // Téléphone (refonte de décembre 2026) : deux lignes au lieu de quatre
      // avant la grille. 1) la date et « Aujourd'hui » — en vue Jour, les
      // flèches s'effacent, le bandeau des jours de la grille les porte déjà ;
      // 2) les vues et « Affichage », où passe aussi le filtre par type.
      //
      // Ordinateur (phase 6) : plus de carte autour des commandes. Une ligne
      // pour la période et les actions, une ligne fine pour la légende, puis
      // la grille — contre quatre rangées encadrées auparavant.
      <div className="@container mb-4 handheld:hidden" data-testid="agenda-toolbar">
        {/* Une ou deux rangées selon la largeur réellement disponible (la
            barre latérale ouverte ou non compte), jamais selon la longueur du
            titre : changer de vue ne fait plus sauter les boutons. 67rem :
            période, vues, « Affichage » et « Nouveau rendez-vous » côte à
            côte ; le titre se tronque s'il le faut. */}
        <div className="flex flex-col gap-3 @min-[67rem]:flex-row @min-[67rem]:items-center @min-[67rem]:justify-between @min-[67rem]:gap-4">
          <div className="flex min-w-0 items-center gap-2 @min-[67rem]:flex-1">
            {/* Les flèches sont des icônes universelles : seules, à 44 px, leur
                intitulé en infobulle. */}
            <span className={`contents ${view === "day" ? "max-sm:hidden" : ""}`}>
              <IconButton label={navLabel(view, "précédent")} onClick={goToPrevious} tooltipSide="bottom" tooltipAlign="start" className="max-xl:border-transparent max-xl:bg-transparent">
                <ChevronLeft aria-hidden="true" className="h-5 w-5" />
              </IconButton>
              <IconButton label={navLabel(view, "suivant")} onClick={goToNext} tooltipSide="bottom" tooltipAlign="start" className="max-xl:border-transparent max-xl:bg-transparent">
                <ChevronRight aria-hidden="true" className="h-5 w-5" />
              </IconButton>
            </span>
            {/* Sous 1280 px : une icône de calendrier avec le jour. Le texte reste
                le nom du bouton, et l'horloge du serveur peut différer. */}
            <Button type="button" variant="secondary" onClick={goToToday} className="max-xl:order-last max-xl:h-11 max-xl:w-11 max-xl:shrink-0 max-xl:border-transparent max-xl:bg-transparent max-xl:p-0">
              <span aria-hidden="true" className="relative flex h-6 w-6 items-center justify-center xl:hidden">
                <Calendar className="absolute inset-0 h-6 w-6" strokeWidth={1.75} />
                <span suppressHydrationWarning className="relative mt-[7px] text-[10px] font-extrabold leading-none tabular-nums">{new Date().getDate()}</span>
              </span>
              <span className="max-xl:sr-only">Aujourd’hui</span>
            </Button>
            <h2 className="ml-1 min-w-0 truncate text-xl font-semibold text-animeo-dark max-xl:order-first max-xl:ml-0 max-xl:flex-1 max-xl:first-letter:uppercase sm:text-lg">
              {/* Téléphone, vue Jour : le mois ; la bande des jours nomme déjà le jour. */}
              {view === "day" ? <><span className="max-sm:hidden">{formatDayLabel(activeDates[0])}</span><span className="sm:hidden">{formatMonthLabel(activeDates[0])}</span></>
                : view === "week" ? formatWeekLabel(weekDates)
                  : view === "month" ? formatMonthLabel(monthDate)
                    : yearValue}
            </h2>
          </div>

          {/* flex-wrap : entre 768 et 1536 px, barre latérale déployée, ces
              trois éléments ne tiennent pas sur une ligne. Sans retour à la
              ligne, « Nouveau rendez-vous » sortait de l'écran — rogné, donc
              inatteignable, alors que la page ne défilait pas latéralement. */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 @min-[67rem]:shrink-0 @min-[67rem]:flex-nowrap">
            <AgendaViewSwitcher value={view} onChange={handleViewChange} />
            <AgendaDisplayMenu value={display} onChange={setDisplay} filter={filter} onFilterChange={setFilter} unavailable={!isGridView} />

            {/* Une seule action pleine dans la barre. « Bloquer un créneau »,
                plus rare, est rangé dans le menu accolé. Sous 1280 px, ces
                deux actions sont derrière le « + » flottant
                (usePageActions, plus haut). */}
            {/* Enveloppe : `hidden` posé sur le bouton double lui-même se
                heurterait à son propre `inline-flex`. */}
            <div className="hidden xl:block">
            <SplitButton
              icon={<Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.75} />}
              onClick={() => openNewAppointment(smartDefaultDateId())}
              menuLabel="Autres actions d’ajout"
              items={[
                { label: "Nouveau rendez-vous", icon: <CalendarPlus aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: () => openNewAppointment(smartDefaultDateId()) },
                { label: "Bloquer un créneau", icon: <Lock aria-hidden="true" className="h-4 w-4 shrink-0" />, onSelect: openBlockSlotModal },
              ]}
            >
              Nouveau rendez-vous
            </SplitButton>
            </div>
          </div>
        </div>

        {view !== "year" ? (
          // Tablette comprise (lot 1, A07) : en Jour et Semaine, la barre des
          // types passe dans « Affichage » ; la grille gagne une ligne.
          <div className={`mt-3 ${isGridView ? "max-xl:hidden" : ""}`}>
            <AgendaFilterBar
              value={filter}
              onChange={setFilter}
              help={isGridView ? [
                `Horaires affichés de ${String(display.dayStart).padStart(2, "0")}:00 à ${String(display.dayEnd).padStart(2, "0")}:00 — à régler dans « Affichage ».`,
                "Cliquez sur une case vide pour créer un rendez-vous ou bloquer le créneau.",
                "Glissez un rendez-vous pour le replanifier ; sur téléphone, appuyez longuement avant de le déplacer.",
                // Ce rappel n'a de sens qu'avec les deux modes : sans cabinet, il n'y a rien à concilier.
                ...(hasCabinet(practiceMode) && visitsHomes(practiceMode) ? ["Agenda unique : un créneau pris au cabinet l’est aussi à domicile, et inversement."] : []),
              ] : []}
            />
          </div>
        ) : null}
      </div>
  );

  return (
    <>
      {/* Pas de phrase d'introduction : sur l'écran le plus ouvert du
          logiciel, chaque ligne gagnée est une heure de plus à l'écran. */}
      <div className="handheld:sr-only"><PageHeader hiddenOnMobile title="Agenda" /></div>

      {/* Au doigt : une seule barre, à la place du bandeau et de la barre d'outils. */}
      <AgendaHandheldBar
        view={view}
        onViewChange={handleViewChange}
        dates={isGridView ? [activeDates[0], activeDates[activeDates.length - 1]] : [monthDate, monthDate]}
        year={yearValue}
        onShiftYear={(delta) => setYearOffset((current) => current + delta)}
        onPickDate={pickDate}
        onToday={() => { goToToday(); showCurrentTime(); }}
        display={display}
        onDisplayChange={setDisplay}
        filter={filter}
        onFilterChange={setFilter}
      />

      {isGridView ? (
        <>
          {rdvAppointment && rdvSlot ? (
            <AgendaFocusBar
              appointment={rdvAppointment}
              slot={rdvSlot}
              onBackToList={() => openManager(rdvAppointment.id)}
              onOpenRecord={() => router.push(`/dashboard/clients/${rdvAppointment.clientId}?animal=${rdvAppointment.animalId}`)}
            />
          ) : null}

          <PendingRequestsPanel requests={pendingRequests} onAction={handlePendingAction} onShow={showOnAgenda} initialOpen={openRequestsParam} />

          {toolbarCard}

          {/* grid-cols-1 (minmax(0,1fr)) : sans lui, la colonne prend la
              largeur minimale de la grille et la page déborde au lieu de
              laisser la grille défiler dans sa carte. */}
          {/* Colonne de droite à partir de 1536 px seulement (audit du
              2026-12-07, A17) : sur un portable de 1280 px, ses 310 px
              coupaient le dimanche de la semaine. En dessous, elle passe
              sous la grille. */}
          <div className="grid grid-cols-1 items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_310px]">
            <WeekPlanner
              highlightedAppointmentId={rdvSlot?.eventId ?? highlightedAppointmentId}
              focusHighlighted={Boolean(rdvSlot)}
              onSelectAppointment={(appointmentId) => { if (appointmentId !== rdvParam) leaveRdv(); }}
              display={display}
              dates={activeDates}
              availability={availability}
              appointmentEvents={filteredAppointmentEvents}
              tourEvents={filteredTourEvents}
              blockedEvents={blockedEvents}
              onPendingAction={handlePendingAction}
              onSelectTour={handleSelectTour}
              onSelectBlockedSlot={handleSelectBlockedSlot}
              onSelectSlot={handleSelectSlot}
              onClearSlot={() => setSlotSelection(null)}
              activeSlot={slotSelection?.selection ?? null}
              onShiftDay={view === "day" ? (delta) => { leaveRdv(); setDayOffset((current) => current + delta); } : undefined}
              onSwipePeriod={swipePeriod}
            />
            {/* Au doigt, le calendrier est derrière le nom du mois, et le prochain rendez-vous à l'accueil. */}
            <div className="contents handheld:hidden"><AgendaSidePanel weekDates={weekDates} tours={tours} tourAppointments={tourAppointments} onSelectDate={jumpToDay} /></div>
          </div>
        </>
      ) : view === "month" ? (
        <>
          <PendingRequestsPanel requests={pendingRequests} onAction={handlePendingAction} onShow={showOnAgenda} initialOpen={openRequestsParam} />

          {toolbarCard}
          <div className="grid grid-cols-1 items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_310px]">
          {/* Le mois est déjà nommé dans la barre : pas de second titre. */}
          <Card className="overflow-hidden p-0 handheld:overflow-visible handheld:bg-transparent! handheld:p-0 max-xl:border-0 max-xl:bg-transparent max-xl:shadow-none sm:p-4">
            <div
              ref={calendarRef}
              onPointerDown={startCalendarSwipe}
              tabIndex={0}
              role="region"
              aria-label="Planning du mois"
              className="swipe-region overflow-x-auto outline-none handheld:-mx-2 handheld:overflow-x-clip focus-visible:ring-2 focus-visible:ring-animeo-dark focus-visible:ring-offset-2"
            >
              <div className="xl:min-w-[720px]">
                <MonthCalendarView
                  monthDate={monthDate}
                  appointments={appointments}
                  tours={tours}
                  availability={availability}
                  filter={filter}
                  selectedDay={selectedDay}
                  onSelectDay={selectMonthDay}
                />
              </div>
            </div>
          </Card>

          {selectedDay ? (
            <div className="2xl:sticky 2xl:top-[calc(var(--content-top)+0.5rem)]">
              <DayDetailPanel date={selectedDay} appointments={appointments} tours={tours} availability={availability} onClose={() => setSelectedDay(null)} onViewDay={() => jumpToDay(selectedDay)} />
            </div>
          ) : (
            <Card className="p-5 text-sm text-animeo-muted max-xl:hidden 2xl:sticky 2xl:top-[calc(var(--content-top)+0.5rem)]">
              Cliquez sur un jour pour voir le détail de ses rendez-vous.
            </Card>
          )}
          </div>
        </>
      ) : (
        <>
          <PendingRequestsPanel requests={pendingRequests} onAction={handlePendingAction} onShow={showOnAgenda} initialOpen={openRequestsParam} />

          {toolbarCard}
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_310px]">
          <div ref={calendarRef} onPointerDown={startCalendarSwipe} className="swipe-region flex flex-col gap-4">
            {/* Sur grand écran, « Résumé annuel » à droite donne déjà ces chiffres. */}
            <div className="xl:hidden"><YearStatsRibbon year={yearValue} appointments={appointments} tours={tours} /></div>
            <Card className="swipe-follow p-4 sm:p-5">
              <YearCalendarView year={yearValue} appointments={appointments} tours={tours} availability={availability} onSelectMonth={jumpToMonth} />
            </Card>
          </div>
          <div className="xl:sticky xl:top-[calc(var(--content-top)+0.5rem)]">
            <YearSidePanel year={yearValue} appointments={appointments} tours={tours} />
          </div>
          </div>
        </>
      )}

      {slotSelection && (slotSelection.pointerType === "mouse" || slotSelection.pointerType === "keyboard") ? (
        <SlotActionMenu
          presentation="popover"
          canClose={canCloseSlots}
          selection={slotSelection.selection}
          date={slotSelection.date}
          closed={slotSelection.closed}
          anchorRect={slotSelection.anchorRect}
          onAction={handleSlotAction}
          onClose={() => setSlotSelection(null)}
        />
      ) : null}

      {slotSelection && slotSelection.pointerType !== "mouse" && slotSelection.pointerType !== "keyboard" ? (
        <SlotActionMenu
          presentation="sheet"
          canClose={canCloseSlots}
          selection={slotSelection.selection}
          date={slotSelection.date}
          closed={slotSelection.closed}
          durations={availableDurations(slotSelection.selection, slotSelection.bounds)}
          onSelectDuration={adjustSlotDuration}
          onAction={handleSlotAction}
          onClose={() => setSlotSelection(null)}
        />
      ) : null}

      {openingRequest ? (
        <ExceptionalOpeningModal
          date={openingRequest.date}
          dateLabel={openingRequest.dateLabel}
          start={openingRequest.start}
          end={openingRequest.end}
          practiceMode={practiceMode}
          closedModes={openingRequest.closedModes}
          closuresUnder={openingRequest.closuresUnder}
          onOpen={openExceptionally}
          onReopenClosures={reopenClosures}
          onClose={() => setOpeningRequest(null)}
        />
      ) : null}

      {confirmingClosedSlot ? (
        <ConfirmModal
          title="Créneau normalement fermé"
          message={`Le ${formatDayLabel(new Date(`${confirmingClosedSlot.date}T12:00:00`)).toLocaleLowerCase("fr-FR")} à ${confirmingClosedSlot.start}, vous n’acceptez pas de réservations. Créer ce rendez-vous ne changera pas vos horaires habituels.`}
          confirmLabel="Créer quand même"
          destructive={false}
          onConfirm={() => {
            const slot = confirmingClosedSlot;
            setConfirmingClosedSlot(null);
            openNewAppointment(slot.date, { date: slot.date, start: slot.start, duration: slot.duration });
          }}
          onClose={() => setConfirmingClosedSlot(null)}
        />
      ) : null}

      {blockedSlotModalDate ? (
        <BlockedSlotModal
          initialDate={blockedSlotModalDate}
          onClose={() => setBlockedSlotModalDate(null)}
          onSave={saveBlockedSlot}
        />
      ) : null}

      {selectedBlockedSlot ? (
        <BlockedSlotPopover
          slot={selectedBlockedSlot.slot}
          anchorRect={selectedBlockedSlot.anchorRect}
          onDelete={unblockSlot}
          onClose={() => setSelectedBlockedSlot(null)}
        />
      ) : null}
    </>
  );
}

function capitalize(value: string) {
  return value.charAt(0).toLocaleUpperCase("fr-FR") + value.slice(1);
}

function navLabel(view: AgendaViewMode, direction: "précédent" | "suivant") {
  const unit = view === "day" ? "le jour" : view === "week" ? "la semaine" : view === "month" ? "le mois" : "l’année";
  const suffix = direction === "précédent" ? (view === "day" || view === "month" ? "précédent" : "précédente") : "suivant" + (view === "week" ? "e" : "");
  return `Afficher ${unit} ${suffix}`;
}

function PendingRequestsPanel({ requests, onAction, onShow, initialOpen = false }: {
  /** ?demandes=1 (tuile de l'accueil, lot 3) : le panneau s'ouvre d'emblée. */
  initialOpen?: boolean;
  requests: PendingRequest[];
  onAction: (action: string, event: PendingRequest) => void;
  /** Amène l'agenda à la date de la demande et l'entoure dans la grille. */
  onShow: (request: PendingRequest) => void;
}) {
  const [open, setOpen] = useState(initialOpen);
  if (requests.length === 0) return null;

  const dateFormatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" });
  const countLabel = `${requests.length} ${requests.length > 1 ? "demandes" : "demande"} à traiter`;

  // Une ligne au-dessus de l'agenda, sur toutes les largeurs (lot 2, A04) :
  // la grille apparaît toujours au premier écran. Le détail s'ouvre à la
  // demande, dans un panneau à droite ; les demandes restent visibles dans
  // la grille, en pointillés.
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="mb-4 flex min-h-12 w-full handheld:hidden items-center gap-2.5 rounded-lg border border-animeo-warning-border bg-animeo-warning-soft px-4 text-left text-sm text-animeo-dark transition hover:brightness-[0.98]"
      >
        {/* Le point bat doucement tant qu'une demande attend (demande de
            Loïc, 2026-12-17) ; immobile si l'appareil réduit les animations. */}
        <span aria-hidden="true" className="relative flex h-2.5 w-2.5 shrink-0">
          <span className="absolute inset-0 rounded-full bg-animeo-warning opacity-70 motion-safe:animate-ping" />
          <span className="relative h-2.5 w-2.5 rounded-full bg-animeo-warning" />
        </span>
        <span className="shrink-0 font-semibold">{countLabel}</span>
        <span className="min-w-0 flex-1 truncate text-animeo-muted max-sm:hidden">{requests.map((request) => request.animal).join(", ")}</span>
        <span className="ml-auto shrink-0 font-semibold">Traiter</span>
      </button>

      {open ? (
        <SidePanel title="Demandes à traiter" meta={`${requests.length} en attente`} onClose={() => setOpen(false)}>
          {/* Une carte par demande, sur un fond plus sombre : chaque demande
              se lit comme un bloc à part (lot 2, demande de Loïc). */}
          <ul className="min-h-full space-y-3 bg-animeo-bg p-4">
            {requests.map((request) => (
              <li key={request.id} className="@container space-y-3 rounded-xl border border-animeo-border bg-animeo-surface p-4">
                <div className="flex items-center justify-between gap-3 border-b border-animeo-border-soft pb-2.5">
                  <p className="text-sm font-semibold text-animeo-dark">
                    {hasSlotOptions(request.appointment)
                      ? <>{request.appointment.slotOptions?.length} horaires proposés</>
                      : <>{capitalize(dateFormatter.format(new Date(`${request.date}T12:00:00`)))} · <span className="tabular-nums">{request.start}</span></>}
                    {" "}<RequestExpiryBadge appointment={request.appointment} />
                  </p>
                  {hasSlotOptions(request.appointment) ? null : (
                    <button type="button" onClick={() => { setOpen(false); onShow(request); }} className="shrink-0 text-sm font-medium text-animeo-dark underline decoration-animeo-border-strong underline-offset-4 hover:decoration-animeo-dark">
                      Voir sur l’agenda
                    </button>
                  )}
                </div>
                <div className="flex min-w-0 items-center gap-3">
                  <SpeciesAvatar species={request.appointment.animalSpecies} photo={request.appointment.animalPhoto} size={44} />
                  <div className="min-w-0">
                    <h3 className="text-[15px] text-animeo-dark [overflow-wrap:anywhere]">
                      <span className="font-semibold">{request.animal}</span>
                      {request.appointment.animalSpecies ? <span className="text-animeo-muted"> ({request.appointment.animalSpecies.toLocaleLowerCase("fr-FR")})</span> : null}
                    </h3>
                    <p className="text-sm text-animeo-muted [overflow-wrap:anywhere]">{request.client}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-animeo-muted">
                      {request.location}
                      {request.outsideKm !== null ? (
                        <span className="font-semibold text-animeo-danger" title="Adresse au-delà de votre secteur d’intervention">Hors secteur · {request.outsideKm} km</span>
                      ) : null}
                    </p>
                  </div>
                </div>
                {request.appointment.notes.trim() ? (
                  <p className="line-clamp-3 whitespace-pre-line rounded-lg bg-animeo-bg px-3 py-2 text-sm text-animeo-dark">
                    <span className="sr-only">Message du client : </span>
                    {request.appointment.notes.trim()}
                  </p>
                ) : null}
                {hasSlotOptions(request.appointment) ? <RequestSlotChoices appointment={request.appointment} compact /> : null}
                {/* Accepter en pleine largeur, puis les deux autres réponses
                    sur une ligne, bords alignés (retour de Loïc, 2026-12-17).
                    « Refuser » court : la carte est celle de l'animal,
                    l'aria-label reste complet. */}
                <div className="grid gap-2">
                  {hasSlotOptions(request.appointment) ? null : <Button type="button" onClick={() => onAction("Accepté", request)} className="w-full whitespace-nowrap">{appointmentLabels.acceptRequest}</Button>}
                  <div className="grid gap-2 @min-[20rem]:grid-cols-[minmax(0,1fr)_auto]">
                    <Button type="button" variant="secondary" className="min-w-0 whitespace-nowrap" onClick={() => { setOpen(false); onAction("Décalage demandé", request); }}>{appointmentLabels.proposeOtherTime}</Button>
                    <Button type="button" variant="danger" className="whitespace-nowrap" aria-label={appointmentLabels.declineRequest} onClick={() => onAction("Refusé", request)}>{appointmentLabels.declineShort}</Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </SidePanel>
      ) : null}
    </>
  );
}
