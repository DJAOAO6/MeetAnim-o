"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CloseButton } from "@/components/ui/close-button";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Icon } from "@/components/ui/icon";
import { IconButton } from "@/components/ui/icon-button";
import { Tabs } from "@/components/ui/tabs";
import { useHasMounted } from "@/components/ui/use-has-mounted";
import { useGeolocation } from "@/components/ui/use-geolocation";
import { notify } from "@/lib/notify";
import { completeAppointmentAction, saveAppointmentAction, updateAppointmentStatusAction } from "@/lib/appointments-actions";
import { findMatchingZone } from "@/lib/booking-validation";
import { geocodeClientAddressAction } from "@/lib/clients-actions";
import { formatEuros, formatFrenchDate } from "@/lib/format";
import { haversineDistanceKm } from "@/lib/geo";
import { formatDistanceMeters, formatDurationSeconds } from "@/lib/maps/map-utils";
import { buildTourMapsLinks } from "@/lib/tour-maps";
import { AVERAGE_SPEED_KMH, ROAD_DETOUR_FACTOR } from "@/lib/tour-estimate";
import { TourRunTimeline } from "@/components/tours/tour-run-timeline";
import { TourRunLive } from "@/components/tours/tour-run-live";
import { TourRunEndpointPicker, type EndpointValue } from "@/components/tours/tour-run-endpoint-picker";
import { TourRunAddStopModal } from "@/components/tours/tour-run-add-stop-modal";
import { TourRunAddClientAppointmentModal, type ClientAppointmentInput } from "@/components/tours/tour-run-add-client-appointment-modal";
import { TourRunOptimizeModal } from "@/components/tours/tour-run-optimize-modal";
import { TourRunReorderConfirmModal } from "@/components/tours/tour-run-reorder-confirm-modal";
import { TourRunRemoveStopModal } from "@/components/tours/tour-run-remove-stop-modal";
import {
  addAppointmentStopsAction,
  addManualStopAction,
  applyOptimizationProposalAction,
  cancelStopAppointmentAction,
  deleteTourRunAction,
  dismissOptimizationProposalAction,
  moveStopAction,
  optimizeTourRunAction,
  recomputeRouteAction,
  removeStopAction,
  reorderStopsAction,
  reverseGeocodeAction,
  updateStopAction,
  updateStopScheduleAction,
  updateTourRunEndpointsAction,
  updateTourRunOptionsAction,
  type OptimizationComparison,
  type ReorderTimeChange,
} from "@/lib/tour-runs-actions";
import type { AvailableAppointmentView, SavedPlaceView, StopToRemove, TourRunView, TourStopView } from "@/lib/tour-runs";
import type { TourRunMapClientPoint, TourRunMapPoint } from "@/components/tours/tour-run-map";
import type { MapClient } from "@/data/tours";
import type { ServiceSettings } from "@/data/settings";
import { ArrowLeft, ChevronLeft, ChevronRight, LocateFixed, Minus, Plus, Sparkles, Users } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-provider";
import { TimeInput } from "@/components/ui/date-time-input";
import { appointmentLabels } from "@/components/appointments/appointment-labels";

// MapLibre s'appuie sur canvas/WebGL — jamais rendu côté serveur (même
// convention que RealMap/Leaflet pour la carte clients).
const TourRunMap = dynamic(() => import("@/components/tours/tour-run-map").then((mod) => mod.TourRunMap), { ssr: false });

type TourRunEditorProps = {
  dateId: string;
  tourRun: TourRunView | null;
  savedPlaces: SavedPlaceView[];
  availableAppointments: AvailableAppointmentView[];
  // Phase 1.3 : réconciliation live avec l'agenda — calculée côté serveur
  // mais restée invisible en interface (audit de conformité, constat n°2).
  unplacedHomeAppointments: AvailableAppointmentView[];
  stopsToRemove: StopToRemove[];
  cabinet: { label: string; address: string | null; latitude: number | null; longitude: number | null };
  mapClients: MapClient[];
  homeServices: ServiceSettings[];
  onClose: () => void;
};

function endpointFrom(value: TourRunView["start"]): EndpointValue {
  return { type: value.type as EndpointValue["type"], savedPlaceId: value.savedPlaceId, address: value.address, latitude: value.latitude, longitude: value.longitude, label: value.label };
}

export function TourRunEditor({ dateId, tourRun, savedPlaces, availableAppointments, unplacedHomeAppointments, stopsToRemove, cabinet, mapClients, homeServices, onClose }: TourRunEditorProps) {
  const confirm = useConfirm();
  const router = useRouter();
  // Avant tout retour anticipé (branche "pas encore de tournée" ci-dessous) :
  // les Hooks doivent s'exécuter dans le même ordre à chaque rendu.
  const hasMounted = useHasMounted();
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"map" | "list">("list");
  // A17 : sur téléphone, « Préparer » (l'éditeur) ou « En route » (le
  // prochain arrêt). Tant qu'on n'a pas choisi : « En route » le jour même
  // s'il reste des arrêts, décidé après le montage (heure du navigateur).
  const [phoneMode, setPhoneMode] = useState<"prepare" | "live" | null>(null);
  const [addStopOpen, setAddStopOpen] = useState(false);
  const [showNearbyClients, setShowNearbyClients] = useState(false);
  // Jamais activée par défaut : la demande d'autorisation du navigateur est
  // intrusive, ne doit s'afficher qu'à un geste explicite.
  const [showLiveLocation, setShowLiveLocation] = useState(false);
  const { position: liveLocation, error: liveLocationError } = useGeolocation(showLiveLocation);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [addingClientStop, setAddingClientStop] = useState(false);
  const [appointmentModalOpen, setAppointmentModalOpen] = useState(false);
  // Phase 3 bis : survol d'un arrêt (timeline → marqueur), rayon du secteur
  // affiché autour de la tournée (calque clients), client en cours de
  // géocodage ("localiser cette adresse" pour un client sans position).
  const [hoveredStopId, setHoveredStopId] = useState<string | null>(null);
  const [sectorRadiusKm, setSectorRadiusKm] = useState(15);
  const [geocodingClientId, setGeocodingClientId] = useState<string | null>(null);
  const [optimizeComparison, setOptimizeComparison] = useState<OptimizationComparison | null>(null);
  const [optimizing, setOptimizing] = useState(false);
  const [applyingOptimization, setApplyingOptimization] = useState(false);
  // Phase 3 ter : un réordonnancement (manuel ou via "Optimiser") qui
  // décalerait l'heure d'un rendez-vous s'arrête ici avant d'écrire quoi
  // que ce soit — jamais en silence. `source` détermine quelle action
  // serveur ré-appeler avec confirmed:true.
  const [pendingReorder, setPendingReorder] = useState<{ orderedStopIds: string[]; changes: ReorderTimeChange[]; source: "manual" | "optimize" } | null>(null);
  const [applyingReorder, setApplyingReorder] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [completingStopId, setCompletingStopId] = useState<string | null>(null);
  // Phase 3 ter (2/2) : retirer un arrêt lié à un rendez-vous propose un
  // choix (garder le rendez-vous vs l'annuler) plutôt qu'un seul bouton.
  const [removeChoiceStopId, setRemoveChoiceStopId] = useState<string | null>(null);
  const [removingStop, setRemovingStop] = useState(false);
  // Phase 3 ter : heure de départ éditable en mode édition (déjà éditable
  // seulement à la création) — resynchronisée depuis la vraie valeur après
  // chaque router.refresh() (succès comme échec serveur). Ajustement pendant
  // le rendu plutôt que dans un effet (même motif qu'ailleurs dans l'app —
  // notifications-bell.tsx), pas de cascade de rendus supplémentaire.
  const [departureTimeDraft, setDepartureTimeDraft] = useState(tourRun?.departureTime ?? "");
  const [lastKnownDepartureTime, setLastKnownDepartureTime] = useState(tourRun?.departureTime ?? "");
  if ((tourRun?.departureTime ?? "") !== lastKnownDepartureTime) {
    setLastKnownDepartureTime(tourRun?.departureTime ?? "");
    setDepartureTimeDraft(tourRun?.departureTime ?? "");
  }

  async function refresh() {
    router.refresh();
  }

  // Phase 3 ter, correctif : un second geste ne doit jamais rester bloqué
  // derrière un recalcul en cours. `busy` reste un indicateur global
  // (l'écran passe en "recalcul" plutôt que de perdre ses distances), mais
  // n'est plus jamais posé à `false` par une réponse devenue périmée — sans
  // ce garde-fou, deux appels imbriqués pouvaient afficher "prêt" alors que
  // le premier tournait encore, laissant lancer un troisième geste sur un
  // état pas encore stabilisé. Les Server Actions ne s'annulent pas
  // vraiment côté réseau (pas d'AbortController possible ici) : ce compteur
  // de génération est l'équivalent honnête accessible — seul le dernier
  // geste compte pour l'état affiché, router.refresh() reflète de toute
  // façon l'état réel en base à la fin.
  const actionGeneration = useRef(0);

  async function runAction<T extends { ok: boolean; error?: string }>(action: () => Promise<T>): Promise<T> {
    const generation = (actionGeneration.current += 1);
    setBusy(true);
    const result = await action();
    if (generation === actionGeneration.current) setBusy(false);
    if (!result.ok && result.error) notify.error(result.error);
    await refresh();
    return result;
  }

  // Survol OU sélection met en avant le même marqueur (phase 3 bis) — le
  // survol est transitoire et prioritaire sur la sélection réelle pour ce
  // seul usage visuel, jamais l'inverse.
  const highlightedStopId = hoveredStopId ?? selectedStopId;

  const mapPoints = useMemo<TourRunMapPoint[]>(() => {
    if (!tourRun) return [];
    const points: TourRunMapPoint[] = [];
    if (tourRun.resolvedStart.coordinates) points.push({ id: "start", lat: tourRun.resolvedStart.coordinates.lat, lng: tourRun.resolvedStart.coordinates.lng, label: "D", title: `Départ · ${tourRun.resolvedStart.label}`, color: "#183b45", kind: "start", draggable: true });
    tourRun.stops.forEach((stop, index) => {
      if (stop.latitude != null && stop.longitude != null) {
        // Phase 3 ter : jamais déplaçable pour un arrêt lié à un rendez-vous
        // (sa position vient de l'adresse du client) — seul un arrêt manuel
        // (type OTHER, sans appointmentId) peut être repositionné.
        points.push({ id: stop.id, lat: stop.latitude, lng: stop.longitude, label: String(index + 1), title: stop.label, color: stop.id === highlightedStopId ? "#e08a3e" : "#4FAF9F", kind: "stop", legDurationSeconds: stop.legDurationSeconds, draggable: !stop.appointmentId });
      }
    });
    if (tourRun.resolvedEnd.coordinates) points.push({ id: "end", lat: tourRun.resolvedEnd.coordinates.lat, lng: tourRun.resolvedEnd.coordinates.lng, label: "A", title: `Arrivée · ${tourRun.resolvedEnd.label}`, color: "#183b45", kind: "end", draggable: true });
    return points;
  }, [tourRun, highlightedStopId]);

  // Phase 3 ter : glisser un marqueur déplaçable (départ, arrivée, arrêt
  // manuel — jamais un arrêt lié à un rendez-vous, voir mapPoints ci-
  // dessus) — géocodage inverse pour un libellé lisible (même action que
  // "Position actuelle" dans TourRunEndpointPicker), puis persistance via
  // l'action serveur déjà existante pour ce type de point.
  async function handlePointDrag(pointId: string, coordinates: { lat: number; lng: number }) {
    if (!tourRun) return;
    const reverse = await reverseGeocodeAction({ latitude: coordinates.lat, longitude: coordinates.lng });
    const label = reverse.ok ? reverse.label : "Position choisie sur la carte";

    if (pointId === "start" || pointId === "end") {
      const nextEndpoint: EndpointValue = { type: "CUSTOM", savedPlaceId: null, address: label, latitude: coordinates.lat, longitude: coordinates.lng, label };
      const result = await runAction(() =>
        updateTourRunEndpointsAction({
          tourRunId: tourRun.id,
          departureTime: tourRun.departureTime,
          start: pointId === "start" ? nextEndpoint : endpointFrom(tourRun.start),
          end: pointId === "end" ? nextEndpoint : endpointFrom(tourRun.end),
        }),
      );
      if (result.ok) notify.success(`${pointId === "start" ? "Départ" : "Arrivée"} déplacé.`);
      return;
    }

    const result = await runAction(() => updateStopAction({ tourRunId: tourRun.id, stopId: pointId, latitude: coordinates.lat, longitude: coordinates.lng, address: label }));
    if (result.ok) notify.success("Arrêt déplacé.");
  }

  // Un client est "du secteur" s'il est dans une zone du motif (par nom de
  // ville — Client n'a pas de code postal en base) ou à moins de
  // sectorRadiusKm de l'un des points de la tournée (départ, arrêts,
  // arrivée) — jamais tous les clients de la base (phase 3 bis).
  const sectorMatch = useMemo(() => {
    const referencePoints = mapPoints.map((point) => ({ lat: point.lat, lng: point.lng }));
    return (client: MapClient): boolean => {
      if (tourRun?.templateZones && findMatchingZone(tourRun.templateZones, undefined, client.city)) return true;
      if (!client.coordinates || referencePoints.length === 0) return false;
      return referencePoints.some((point) => haversineDistanceKm(point, client.coordinates!) <= sectorRadiusKm);
    };
  }, [mapPoints, tourRun, sectorRadiusKm]);

  const sectorClients = useMemo(() => mapClients.filter((client) => client.coordinates != null && sectorMatch(client)), [mapClients, sectorMatch]);

  // Listés à part sous la carte plutôt que devinés à une position : voir
  // getMapClients (plus de repli par ville) et geocodeClientAddressAction
  // (bouton "localiser"). Uniquement ceux du secteur par zone (la
  // comparaison par rayon est impossible sans coordonnées).
  const unlocatedSectorClients = useMemo(
    () => (tourRun?.templateZones ? mapClients.filter((client) => client.coordinates == null && findMatchingZone(tourRun.templateZones!, undefined, client.city)) : []),
    [mapClients, tourRun],
  );

  const clientPoints = useMemo<TourRunMapClientPoint[]>(() => {
    if (!showNearbyClients) return [];
    return sectorClients.map((client): TourRunMapClientPoint => ({
      id: client.id,
      lat: client.coordinates!.lat,
      lng: client.coordinates!.lng,
      label: `${client.animalName} — ${client.ownerName}`,
      title: `${client.animalName} — ${client.ownerName} (${client.city})${client.dueForReminder ? " · À relancer" : ""}`,
      dueForReminder: client.dueForReminder,
    }));
  }, [sectorClients, showNearbyClients]);

  async function handleGeocodeClient(clientId: string) {
    setGeocodingClientId(clientId);
    const result = await geocodeClientAddressAction(clientId);
    setGeocodingClientId(null);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    notify.success("Adresse localisée.");
    router.refresh();
  }

  const selectedClient = selectedClientId ? mapClients.find((client) => client.id === selectedClientId) ?? null : null;

  // Première heure libre estimée après le dernier arrêt (ou le départ, si
  // la journée est encore vide) — simple proposition affichée dans le
  // formulaire, jamais imposée : la vraie validation reste entièrement
  // celle de saveAppointmentAction (conflit, tampon de trajet), pas
  // recalculée ici. Même formule à vol d'oiseau que checkGeographicWarningAction
  // (tour-estimate.ts), pas une nouvelle logique.
  function suggestedStartFor(clientCoordinates: { lat: number; lng: number } | null): string | null {
    if (!tourRun) return null;
    const lastStop = tourRun.stops[tourRun.stops.length - 1];
    const baseTime = lastStop?.departureTime ?? tourRun.departureTime;
    if (!baseTime) return null;
    const [hours, minutes] = baseTime.split(":").map(Number);
    let totalMinutes = hours * 60 + minutes;
    const fromCoordinates = lastStop?.latitude != null && lastStop?.longitude != null
      ? { lat: lastStop.latitude, lng: lastStop.longitude }
      : tourRun.resolvedStart.coordinates;
    if (fromCoordinates && clientCoordinates) {
      totalMinutes += Math.round((haversineDistanceKm(fromCoordinates, clientCoordinates) * ROAD_DETOUR_FACTOR / AVERAGE_SPEED_KMH) * 60);
    }
    totalMinutes += tourRun.safetyBufferMinutes;
    const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
    return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
  }

  const [clientAppointmentError, setClientAppointmentError] = useState<string | null>(null);

  // Crée un vrai rendez-vous à domicile (saveAppointmentAction — mêmes
  // contrôles de conflit et de tampon de trajet que partout ailleurs dans
  // l'app), puis l'attache à la journée comme un arrêt normal
  // (addAppointmentStopsAction, déjà utilisée par "+ Ajouter un arrêt") —
  // jamais un TourStop manuel sans rendez-vous derrière.
  async function handleCreateClientAppointment(input: ClientAppointmentInput) {
    if (!tourRun || !selectedClient) return;
    setAddingClientStop(true);
    setClientAppointmentError(null);
    const result = await saveAppointmentAction({
      date: dateId,
      start: input.start,
      duration: input.duration,
      clientId: selectedClient.clientId,
      clientName: selectedClient.ownerName,
      animalId: selectedClient.id,
      animalName: selectedClient.animalName,
      animalSpecies: selectedClient.species,
      serviceName: input.serviceName,
      mode: "home",
      location: selectedClient.address,
      city: selectedClient.city,
      latitude: selectedClient.coordinates?.lat,
      longitude: selectedClient.coordinates?.lng,
      price: input.price,
      status: "confirmed",
      notes: input.notes,
    });
    if (!result.ok) {
      setAddingClientStop(false);
      setClientAppointmentError(result.error);
      return;
    }
    const stopResult = await addAppointmentStopsAction({ tourRunId: tourRun.id, appointmentIds: [result.appointment.id] });
    setAddingClientStop(false);
    if (!stopResult.ok) notify.error(stopResult.error);
    notify.success("Rendez-vous créé et ajouté à la tournée.");
    setAppointmentModalOpen(false);
    setSelectedClientId(null);
    router.refresh();
  }

  // Unification des tournées, phase 3 : marque le rendez-vous lié à l'arrêt
  // comme réalisé — même action serveur que l'agenda (completeAppointmentAction),
  // jamais un chemin parallèle propre aux tournées.
  async function handleCompleteStop(stopId: string, appointmentId: string) {
    // Même question que dans l'agenda avant de marquer la consultation réalisée.
    const stop = tourRun?.stops.find((candidate) => candidate.id === stopId);
    if (!(await confirm({
      title: "Marquer comme terminé ?",
      message: `${stop?.label ?? "Cet arrêt"} : la consultation sera ajoutée au dossier de l’animal.`,
      confirmLabel: appointmentLabels.complete,
      destructive: false,
    }))) return;
    setCompletingStopId(stopId);
    const result = await completeAppointmentAction(appointmentId);
    setCompletingStopId(null);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    notify.success("Consultation marquée comme réalisée.");
    router.refresh();
  }

  // Phase 3 ter (2/2) : "retirer" (garde le rendez-vous) et "annuler le
  // rendez-vous" (le supprime) sont deux gestes distincts — un arrêt
  // manuel (sans rendez-vous) se retire directement, rien à distinguer.
  function requestRemoveStop(stopId: string) {
    const stop = tourRun?.stops.find((candidate) => candidate.id === stopId);
    if (!stop) return;
    if (stop.appointmentId) { setRemoveChoiceStopId(stopId); return; }
    void confirm({
      title: "Retirer cette étape ?",
      message: "L’étape quitte la tournée et l’itinéraire est recalculé.",
      confirmLabel: "Retirer",
    }).then((ok) => { if (ok) void handleRemoveFromTour(stopId); });
  }

  async function handleRemoveFromTour(stopId: string) {
    if (!tourRun) return;
    const stop = tourRun.stops.find((candidate) => candidate.id === stopId);
    if (!stop) return;
    setRemovingStop(true);
    const result = await removeStopAction({ tourRunId: tourRun.id, stopId });
    setRemovingStop(false);
    setRemoveChoiceStopId(null);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    notify.success(`« ${stop.label} » retiré de la tournée.`, { action: { label: "Annuler", onClick: () => undoRemoveStop(stop) } });
    router.refresh();
  }

  async function undoRemoveStop(stop: TourStopView) {
    if (!tourRun) return;
    const result = stop.appointmentId
      ? await addAppointmentStopsAction({ tourRunId: tourRun.id, appointmentIds: [stop.appointmentId] })
      : await addManualStopAction({ tourRunId: tourRun.id, type: stop.type as "OTHER", label: stop.label, address: stop.address, latitude: stop.latitude, longitude: stop.longitude, serviceDurationMinutes: stop.serviceDurationMinutes });
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    notify.success("Arrêt restauré.");
    router.refresh();
  }

  async function handleCancelStopAppointment(stopId: string) {
    if (!tourRun) return;
    const stop = tourRun.stops.find((candidate) => candidate.id === stopId);
    if (!stop || !stop.appointmentId) return;
    setRemovingStop(true);
    const result = await cancelStopAppointmentAction({ tourRunId: tourRun.id, stopId });
    setRemovingStop(false);
    setRemoveChoiceStopId(null);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    notify.success(`Rendez-vous de « ${stop.label} » annulé.`, { action: { label: "Annuler", onClick: () => undoCancelStopAppointment(stop) } });
    router.refresh();
  }

  async function undoCancelStopAppointment(stop: TourStopView) {
    if (!tourRun || !stop.appointmentId) return;
    const statusResult = await updateAppointmentStatusAction(stop.appointmentId, "confirmed");
    if (!statusResult.ok) {
      notify.error(statusResult.error);
      return;
    }
    const stopResult = await addAppointmentStopsAction({ tourRunId: tourRun.id, appointmentIds: [stop.appointmentId] });
    if (!stopResult.ok) {
      notify.error(stopResult.error);
      return;
    }
    notify.success("Rendez-vous restauré.");
    router.refresh();
  }

  // Unification des tournées, correctif "un seul chemin de création" :
  // TourRunEditor n'est monté que pour une date qui a déjà une TourRun
  // (voir ToursView) — plus de formulaire de création interne dupliqué,
  // le seul chemin de création reste NewTourDayModal.
  if (!tourRun) return null;

  const appointmentStopCount = tourRun.stops.filter((stop) => stop.type === "APPOINTMENT").length;
  const consultationMinutes = tourRun.stops.reduce((sum, stop) => sum + (stop.serviceDurationMinutes ?? 0), 0);
  const revenue = tourRun.stops.reduce((sum, stop) => sum + (stop.price ?? 0), 0);
  const lastStop = tourRun.stops[tourRun.stops.length - 1];
  const estimatedEnd = lastStop?.departureTime ?? tourRun.departureTime;
  const canOptimize = tourRun.stops.filter((stop) => stop.latitude != null && stop.longitude != null).length >= 2 && tourRun.resolvedStart.coordinates != null && tourRun.resolvedEnd.coordinates != null;

  // Unification des tournées, phase 3 : quatre états distincts plutôt qu'un
  // message générique (une journée à zéro arrêt n'est pas "terminée") —
  // seuls les arrêts liés à un rendez-vous comptent, un arrêt "autre" (pause,
  // fournisseur…) n'a pas de notion de réalisé.
  const appointmentStops = tourRun.stops.filter((stop) => stop.appointmentId);
  const completedAppointmentStops = appointmentStops.filter((stop) => stop.completedAt);
  const pendingAppointmentStops = appointmentStops.filter((stop) => !stop.completedAt);
  // "En cours" dépend de l'heure murale du navigateur — jamais calculé au
  // premier rendu serveur (toujours "à venir" tant que hasMounted est faux),
  // pour ne jamais désaccorder le rendu serveur du premier rendu client. Et
  // seulement pour la journée d'aujourd'hui : comparer une heure à
  // l'horloge murale n'a aucun sens pour une journée passée ou future (un
  // arrêt à 10h d'une tournée du mois prochain ne peut pas être "en cours"
  // simplement parce qu'il est 10h30 aujourd'hui).
  const isToday = dateId === new Date().toISOString().slice(0, 10);
  const nowHHMM = hasMounted && isToday ? new Date().toTimeString().slice(0, 5) : null;
  const currentStop = nowHHMM ? pendingAppointmentStops.find((stop) => stop.arrivalTime != null && stop.arrivalTime <= nowHHMM) ?? null : null;
  const effectivePhoneMode = phoneMode ?? (hasMounted && isToday && pendingAppointmentStops.length > 0 ? "live" : "prepare");
  const live = effectivePhoneMode === "live";
  const progressStatus: "empty" | "completed" | "inProgress" | "upcoming" =
    appointmentStops.length === 0 ? "empty" :
    completedAppointmentStops.length === appointmentStops.length ? "completed" :
    currentStop ? "inProgress" :
    "upcoming";
  const progressLabel = {
    empty: "Aucun arrêt pour l’instant.",
    completed: "Tous les arrêts sont terminés.",
    inProgress: `Arrêt en cours : ${currentStop?.label ?? ""}`,
    upcoming: `${pendingAppointmentStops.length} arrêt${pendingAppointmentStops.length > 1 ? "s" : ""} à venir.`,
  }[progressStatus];

  const mapsResult = buildTourMapsLinks(
    tourRun.resolvedStart.coordinates,
    tourRun.stops.map((stop) => ({ coordinates: stop.latitude != null && stop.longitude != null ? { lat: stop.latitude, lng: stop.longitude } : null })),
  );

  async function handleOptimize() {
    setOptimizing(true);
    const result = await optimizeTourRunAction(tourRun!.id);
    setOptimizing(false);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    setOptimizeComparison(result.comparison);
  }

  async function handleApplyOptimization() {
    setApplyingOptimization(true);
    const result = await applyOptimizationProposalAction(tourRun!.id);
    setApplyingOptimization(false);
    setOptimizeComparison(null);

    if (!result.ok) {
      if ("error" in result) {
        notify.error(result.error);
        await refresh();
      } else {
        setPendingReorder({ orderedStopIds: result.orderedStopIds, changes: result.changes, source: "optimize" });
      }
      return;
    }
    notify.success("Proposition appliquée.");
    router.refresh();
  }

  async function handleDismissOptimization() {
    await dismissOptimizationProposalAction(tourRun!.id);
    setOptimizeComparison(null);
    router.refresh();
  }

  async function performReorder(orderedStopIds: string[]) {
    const generation = (actionGeneration.current += 1);
    setBusy(true);
    const result = await reorderStopsAction({ tourRunId: tourRun!.id, orderedStopIds });
    if (generation === actionGeneration.current) setBusy(false);

    if (!result.ok) {
      if ("error" in result) {
        notify.error(result.error);
      } else {
        setPendingReorder({ orderedStopIds: result.orderedStopIds, changes: result.changes, source: "manual" });
        return;
      }
    }
    await refresh();
  }

  async function performMove(stopId: string, direction: "up" | "down") {
    const generation = (actionGeneration.current += 1);
    setBusy(true);
    const result = await moveStopAction({ tourRunId: tourRun!.id, stopId, direction });
    if (generation === actionGeneration.current) setBusy(false);

    if (!result.ok) {
      if ("error" in result) {
        notify.error(result.error);
      } else {
        setPendingReorder({ orderedStopIds: result.orderedStopIds, changes: result.changes, source: "manual" });
        return;
      }
    }
    await refresh();
  }

  async function confirmPendingReorder() {
    if (!pendingReorder) return;
    setApplyingReorder(true);

    const result =
      pendingReorder.source === "optimize"
        ? await applyOptimizationProposalAction(tourRun!.id, true)
        : await reorderStopsAction({ tourRunId: tourRun!.id, orderedStopIds: pendingReorder.orderedStopIds, confirmed: true });

    setApplyingReorder(false);
    const changeCount = pendingReorder.changes.length;
    setPendingReorder(null);

    if (!result.ok) {
      notify.error("error" in result ? result.error : "Une erreur est survenue. Réessayez.");
      await refresh();
      return;
    }
    notify.success(changeCount > 1 ? `${changeCount} rendez-vous replacés.` : "Rendez-vous replacé.");
    await refresh();
  }

  const timeline = (
    <TourRunTimeline
      stops={tourRun.stops}
      selectedId={selectedStopId}
      onSelect={setSelectedStopId}
      onHoverStop={setHoveredStopId}
      onReorder={(orderedStopIds) => performReorder(orderedStopIds)}
      onMove={(stopId, direction) => performMove(stopId, direction)}
      onRemove={requestRemoveStop}
      onToggleFlexible={(stopId, flexible) => runAction(() => updateStopAction({ tourRunId: tourRun.id, stopId, flexible, locked: !flexible }))}
      onFindSolution={canOptimize ? handleOptimize : undefined}
      onComplete={handleCompleteStop}
      completingId={completingStopId}
      onEditSchedule={(stopId, patch) => runAction(() => updateStopScheduleAction({ tourRunId: tourRun.id, stopId, ...patch }))}
      onEditTimeWindow={(stopId, patch) => runAction(() => updateStopAction({ tourRunId: tourRun.id, stopId, timeWindowStart: patch.timeWindowStart, timeWindowEnd: patch.timeWindowEnd }))}
    />
  );

  return (
    <div className="space-y-6">
      <EditorHeader dateId={dateId} onClose={onClose} onChangeDate={(next) => router.push(`/dashboard/tournees?date=${next}`)} />

      <div className="rounded-2xl bg-animeo-bg p-1 lg:hidden">
        <Tabs label="Préparer ou suivre la tournée" stretch tabs={PHONE_MODES} value={effectivePhoneMode} onChange={setPhoneMode} />
      </div>

      {live ? (
        <div className="lg:hidden">
          <h2 className="mb-2 text-lg font-semibold text-animeo-dark">{tourRun.name}</h2>
          <TourRunLive
            stops={tourRun.stops}
            completingId={completingStopId}
            onComplete={handleCompleteStop}
            onShowMap={() => { setPhoneMode("prepare"); setMobileView("map"); }}
          />
        </div>
      ) : null}

      <div className={`space-y-6 ${live ? "max-lg:hidden" : ""}`}>
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-black text-animeo-dark">{tourRun.name}</h2>
            <p className="mt-1 text-sm font-bold text-animeo-muted">
              {appointmentStopCount} RDV · {tourRun.totalDistanceMeters != null ? formatDistanceMeters(tourRun.totalDistanceMeters) : "—"}
              {tourRun.totalDurationSeconds != null ? ` · ${formatDurationSeconds(tourRun.totalDurationSeconds)} de route` : ""}
              {estimatedEnd ? ` · fin estimée ${estimatedEnd}` : ""}
              {revenue > 0 ? ` · ${formatEuros(revenue)} prévus` : ""}
            </p>
            {consultationMinutes > 0 ? <p className="mt-0.5 text-xs font-semibold text-animeo-muted">{Math.floor(consultationMinutes / 60)}h{String(consultationMinutes % 60).padStart(2, "0")} de consultations</p> : null}
            {tourRun.isRouteEstimate ? <p className="mt-1 text-xs font-bold text-animeo-warning">≈ Estimation à vol d’oiseau — itinéraire réel indisponible pour le moment.</p> : null}
            <p className="mt-1.5 text-xs font-extrabold text-animeo-dark">{progressLabel}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {mapsResult.links.map((link) => (
              <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-animeo px-4 text-sm font-extrabold text-white transition hover:bg-animeo-hover">
                <Icon name="car" className="h-4 w-4" />
                {mapsResult.links.length > 1 ? link.label : "Itinéraire complet"}
              </a>
            ))}
            <Button type="button" variant="secondary" onClick={() => setAddStopOpen(true)} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>Ajouter un arrêt</Button>
            {canOptimize ? (
              <Button type="button" variant="secondary" onClick={handleOptimize} disabled={optimizing} icon={<Sparkles aria-hidden="true" className="h-4 w-4" />}>
                {optimizing ? "Calcul…" : "Optimiser"}
              </Button>
            ) : null}
            <Button type="button" variant="secondary" onClick={() => runAction(() => recomputeRouteAction(tourRun.id))} disabled={busy}>Recalculer</Button>
          </div>
        </div>
        {mapsResult.excludedStopCount > 0 ? (
          <p className="mt-2 text-xs font-bold text-animeo-danger">
            {mapsResult.excludedStopCount > 1 ? `${mapsResult.excludedStopCount} arrêts sans adresse localisée ne sont pas dans l’itinéraire.` : "1 arrêt sans adresse localisée n’est pas dans l’itinéraire."}
          </p>
        ) : null}

        {/* Phase 1.3 : réconciliation live avec l'agenda, source de vérité
            des rendez-vous — jamais résolue automatiquement, seulement
            signalée pour que l'utilisatrice décide en un clic. */}
        {stopsToRemove.length > 0 ? (
          <div className="mt-3 rounded-xl bg-animeo-danger-soft p-3">
            <p className="mb-2 text-xs font-medium text-animeo-danger">
              {stopsToRemove.length > 1 ? `${stopsToRemove.length} arrêts à retirer` : "1 arrêt à retirer"}
            </p>
            <ul className="space-y-1.5">
              {stopsToRemove.map((stop) => (
                <li key={stop.stopId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-bold text-animeo-dark">
                    {stop.label} <span className="font-semibold text-animeo-danger">— {stop.reason === "cancelled" ? "rendez-vous annulé" : "rendez-vous déplacé à une autre date"}</span>
                  </span>
                  {/* Secondaire, pas rouge pâle : sur ce fond rouge pâle, il n'aurait plus de forme. */}
                  <Button type="button" variant="secondary" onClick={() => runAction(() => removeStopAction({ tourRunId: tourRun.id, stopId: stop.stopId }))} disabled={busy} className="shrink-0">Retirer</Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {unplacedHomeAppointments.length > 0 ? (
          <div className="mt-3 rounded-xl bg-animeo-soft p-3">
            <p className="mb-2 text-xs font-medium text-animeo-dark">
              {unplacedHomeAppointments.length > 1 ? `${unplacedHomeAppointments.length} rendez-vous à placer` : "1 rendez-vous à placer"}
            </p>
            <ul className="space-y-1.5">
              {unplacedHomeAppointments.map((appointment) => (
                <li key={appointment.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-bold text-animeo-dark">{appointment.start} · {appointment.animalName} — {appointment.clientName}</span>
                  <Button type="button" variant="secondary" onClick={() => runAction(() => addAppointmentStopsAction({ tourRunId: tourRun.id, appointmentIds: [appointment.id] }))} disabled={busy} className="shrink-0">Ajouter à la tournée</Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="mt-5">
          <label htmlFor="tour-run-departure-time-edit" className="mb-1.5 block text-xs font-medium text-animeo-muted">Heure de départ</label>
          <TimeInput
            id="tour-run-departure-time-edit"
            value={departureTimeDraft}
            onChange={(event) => setDepartureTimeDraft(event.target.value)}
            onBlur={() => {
              if (departureTimeDraft && departureTimeDraft !== tourRun.departureTime) {
                runAction(() => updateTourRunEndpointsAction({ tourRunId: tourRun.id, departureTime: departureTimeDraft, start: endpointFrom(tourRun.start), end: endpointFrom(tourRun.end) }));
              }
            }}
            className="min-h-11 w-full max-w-[160px] rounded-xl border border-animeo-border bg-white px-3 text-sm font-bold text-animeo-dark"
          />
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TourRunEndpointPicker
            label="Départ"
            value={endpointFrom(tourRun.start)}
            onChange={(next) => runAction(() => updateTourRunEndpointsAction({ tourRunId: tourRun.id, departureTime: tourRun.departureTime, start: next, end: endpointFrom(tourRun.end) }))}
            savedPlaces={savedPlaces}
            departureKnown={cabinet.latitude != null} departureLabel={cabinet.label}
          />
          <TourRunEndpointPicker
            label="Arrivée"
            value={endpointFrom(tourRun.end)}
            onChange={(next) => runAction(() => updateTourRunEndpointsAction({ tourRunId: tourRun.id, departureTime: tourRun.departureTime, start: endpointFrom(tourRun.start), end: next }))}
            savedPlaces={savedPlaces}
            departureKnown={cabinet.latitude != null} departureLabel={cabinet.label}
            allowMirrorStart
            allowLastAppointment
          />
        </div>

        <Button type="button" variant="secondary" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen((current) => !current)} icon={advancedOpen ? <Minus aria-hidden="true" className="h-4 w-4" /> : <Plus aria-hidden="true" className="h-4 w-4" />} className="mt-4">
          {advancedOpen ? "Masquer les options avancées" : "Options avancées"}
        </Button>
        {advancedOpen ? (
          <AdvancedOptions
            tourRun={tourRun}
            busy={busy}
            onSave={(patch) => runAction(() => updateTourRunOptionsAction({ tourRunId: tourRun.id, safetyBufferMinutes: tourRun.safetyBufferMinutes, lunchBreakEnabled: tourRun.lunchBreakEnabled, lunchBreakStart: tourRun.lunchBreakStart, lunchBreakEnd: tourRun.lunchBreakEnd, optimizationPreference: tourRun.optimizationPreference as "TIME" | "DISTANCE" | "BALANCED", avoidTolls: tourRun.avoidTolls, avoidHighways: tourRun.avoidHighways, avoidFerries: tourRun.avoidFerries, ...patch }))}
          />
        ) : null}
      </Card>

      {/* Bascule mobile : la carte et la timeline occupent chacune tout l'écran sous 1024px plutôt que de s'écraser côte à côte. */}
      <div className="rounded-2xl bg-animeo-bg p-1 lg:hidden">
        <Tabs label="Carte ou tournée" stretch tabs={MOBILE_VIEWS} value={mobileView} onChange={setMobileView} />
      </div>

      {/* Timeline à gauche (largeur fixe, comme une liste de travail), carte à
          droite en pleine hauteur collante — la carte n'est plus un bloc en
          bas de page, c'est la moitié de l'écran (phase 3 bis). */}
      <div className="grid gap-6 lg:grid-cols-[380px_1fr] lg:items-start">
        <Card className={`${mobileView === "list" ? "block" : "hidden lg:block"} overflow-hidden lg:sticky lg:top-[calc(var(--content-top)+0.5rem)]`}>
          <div className="flex items-center justify-between border-b border-animeo-border-soft p-4">
            <h3 className="text-sm font-medium text-animeo-dark">Ma tournée</h3>
            {busy ? <span className="text-xs font-bold text-animeo-muted">Recalcul…</span> : null}
          </div>
          {/* Reste utilisable pendant un recalcul (phase 3 ter, correctif) :
              les distances affichées sont les précédentes jusqu'au prochain
              router.refresh(), jamais un vide, et l'interaction n'est plus
              coupée — un second geste prend le dessus (voir le compteur de
              génération de runAction) plutôt que de rester bloqué derrière
              un premier recalcul encore en cours. */}
          <div className={`max-h-[620px] overflow-y-auto p-2 transition-opacity ${busy ? "opacity-60" : ""}`}>{timeline}</div>
        </Card>

        <div className={mobileView === "map" ? "block" : "hidden lg:block"}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" active={showNearbyClients} aria-pressed={showNearbyClients} onClick={() => { setShowNearbyClients((current) => !current); setSelectedClientId(null); }} icon={<Users aria-hidden="true" className="h-4 w-4" />}>
              {showNearbyClients ? "Masquer" : "Afficher"} les clients du secteur ({sectorClients.length})
            </Button>
            {showNearbyClients ? (
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-animeo-muted">
                Rayon
                <select value={sectorRadiusKm} onChange={(event) => setSectorRadiusKm(Number(event.target.value))} className="min-h-8 rounded-lg border border-animeo-border bg-white px-2 text-xs font-extrabold text-animeo-dark">
                  {[15, 30, 50].map((km) => <option key={km} value={km}>{km} km</option>)}
                </select>
              </label>
            ) : null}
            <Button type="button" variant="secondary" active={showLiveLocation} aria-pressed={showLiveLocation} onClick={() => setShowLiveLocation((current) => !current)} icon={<LocateFixed aria-hidden="true" className="h-4 w-4" />}>
              {showLiveLocation ? "Masquer ma position" : "Afficher ma position"}
            </Button>
            {showLiveLocation && liveLocationError ? <span className="text-xs font-bold text-animeo-danger">{liveLocationError}</span> : null}
          </div>
          <TourRunMap
            points={mapPoints}
            routeGeometry={tourRun.routeGeometry}
            selectedId={highlightedStopId}
            onSelect={setSelectedStopId}
            heightClassName="h-[420px] lg:h-[720px]"
            clientPoints={clientPoints}
            liveLocation={liveLocation}
            onClientSelect={setSelectedClientId}
            onPointDrag={handlePointDrag}
            defaultCenter={cabinet.latitude != null && cabinet.longitude != null ? [cabinet.longitude, cabinet.latitude] : null}
            overlay={selectedClient ? (
              <Card className="p-3">
                <p className="text-xs font-black text-animeo-dark">{selectedClient.animalName} — {selectedClient.ownerName}</p>
                <p className="mt-0.5 text-xs font-semibold text-animeo-muted">
                  {selectedClient.city} · {selectedClient.lastConsultation}
                  {selectedClient.dueForReminder ? " · À relancer" : ""}
                </p>
                <div className="mt-2 flex gap-2">
                  <Button type="button" onClick={() => { setClientAppointmentError(null); setAppointmentModalOpen(true); }} className="flex-1">Ajouter à la tournée</Button>
                  <CloseButton onClick={() => setSelectedClientId(null)} tooltipSide="top" />
                </div>
              </Card>
            ) : undefined}
          />
          {showNearbyClients && unlocatedSectorClients.length > 0 ? (
            <div className="mt-3 rounded-2xl border border-dashed border-animeo-warning-border bg-animeo-warning-soft p-3">
              <p className="text-xs font-extrabold text-animeo-warning">Clients du secteur sans adresse localisée</p>
              <ul className="mt-2 space-y-1.5">
                {unlocatedSectorClients.map((client) => (
                  <li key={client.id} className="flex items-center justify-between gap-2 text-xs font-semibold text-animeo-dark">
                    <span className="truncate">{client.animalName} — {client.ownerName} ({client.city})</span>
                    <Button type="button" variant="secondary" onClick={() => handleGeocodeClient(client.clientId)} disabled={geocodingClientId === client.clientId} className="shrink-0">
                      {geocodingClientId === client.clientId ? "Localisation…" : "Localiser"}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
      </div>

      {addStopOpen ? (
        <TourRunAddStopModal
          availableAppointments={availableAppointments}
          onAddAppointments={async (appointmentIds) => {
            const result = await addAppointmentStopsAction({ tourRunId: tourRun.id, appointmentIds });
            if (!result.ok) notify.error(result.error);
            setAddStopOpen(false);
            await refresh();
          }}
          onAddManual={async (input) => {
            const result = await addManualStopAction({ tourRunId: tourRun.id, type: input.type as "OTHER", label: input.label, address: input.address, latitude: input.latitude, longitude: input.longitude });
            if (!result.ok) notify.error(result.error);
            setAddStopOpen(false);
            await refresh();
          }}
          onSelectClient={(animalId) => {
            setAddStopOpen(false);
            setClientAppointmentError(null);
            setSelectedClientId(animalId);
            setAppointmentModalOpen(true);
          }}
          onClose={() => setAddStopOpen(false)}
        />
      ) : null}

      {appointmentModalOpen && selectedClient ? (
        <TourRunAddClientAppointmentModal
          client={selectedClient}
          services={homeServices}
          suggestedStart={suggestedStartFor(selectedClient.coordinates)}
          submitting={addingClientStop}
          error={clientAppointmentError}
          onSubmit={handleCreateClientAppointment}
          onClose={() => setAppointmentModalOpen(false)}
        />
      ) : null}

      {removeChoiceStopId ? (
        <TourRunRemoveStopModal
          stopLabel={tourRun.stops.find((stop) => stop.id === removeChoiceStopId)?.label ?? ""}
          submitting={removingStop}
          onRemoveFromTour={() => handleRemoveFromTour(removeChoiceStopId)}
          onCancelAppointment={() => handleCancelStopAppointment(removeChoiceStopId)}
          onClose={() => setRemoveChoiceStopId(null)}
        />
      ) : null}

      {optimizeComparison ? (
        <TourRunOptimizeModal comparison={optimizeComparison} applying={applyingOptimization} onApply={handleApplyOptimization} onDismiss={handleDismissOptimization} />
      ) : null}

      {pendingReorder ? (
        <TourRunReorderConfirmModal changes={pendingReorder.changes} applying={applyingReorder} onConfirm={confirmPendingReorder} onCancel={() => setPendingReorder(null)} />
      ) : null}

      {deleteConfirmOpen ? (
        <ConfirmModal
          title="Supprimer cette tournée ?"
          message="Les rendez-vous eux-mêmes ne sont pas supprimés, seule la tournée (l'itinéraire) l'est."
          confirmLabel="Supprimer"
          onConfirm={async () => {
            const result = await deleteTourRunAction(tourRun.id);
            if (!result.ok) notify.error(result.error);
            setDeleteConfirmOpen(false);
            onClose();
          }}
          onClose={() => setDeleteConfirmOpen(false)}
        />
      ) : null}

      {/* Unification des tournées, phase 3 : la suppression reste à l'écart,
          en bas de page, plutôt que dans la rangée d'actions — ce n'est pas
          un geste courant. */}
      <div className={`text-center ${live ? "max-lg:hidden" : ""}`}>
        <Button type="button" variant="danger" onClick={() => setDeleteConfirmOpen(true)}>Supprimer cette journée</Button>
      </div>
    </div>
  );
}

const PHONE_MODES = [
  { id: "prepare", label: "Préparer" },
  { id: "live", label: "En route" },
] as const;

const MOBILE_VIEWS = [
  { id: "map", label: "Carte" },
  { id: "list", label: "Tournée" },
] as const;

function EditorHeader({ dateId, onClose, onChangeDate }: { dateId: string; onClose: () => void; onChangeDate: (dateId: string) => void }) {
  const date = new Date(`${dateId}T00:00:00.000Z`);

  function shift(days: number) {
    const next = new Date(date);
    next.setUTCDate(next.getUTCDate() + days);
    onChangeDate(next.toISOString().slice(0, 10));
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button type="button" variant="secondary" onClick={onClose} icon={<ArrowLeft aria-hidden="true" className="h-4 w-4" />}>Retour</Button>
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-2">
        <IconButton label="Jour précédent" onClick={() => shift(-1)} tooltipSide="bottom">
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </IconButton>
        <span className="min-w-0 flex-1 text-center text-sm font-extrabold text-animeo-dark sm:min-w-[220px] sm:flex-none">{formatFrenchDate(date)}</span>
        <IconButton label="Jour suivant" onClick={() => shift(1)} tooltipSide="bottom">
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </IconButton>
        <Button type="button" variant="secondary" onClick={() => onChangeDate(new Date().toISOString().slice(0, 10))}>Aujourd’hui</Button>
      </div>
    </div>
  );
}

function AdvancedOptions({ tourRun, busy, onSave }: { tourRun: TourRunView; busy: boolean; onSave: (patch: Partial<{ safetyBufferMinutes: number; avoidTolls: boolean; avoidHighways: boolean; avoidFerries: boolean; optimizationPreference: "TIME" | "DISTANCE" | "BALANCED" }>) => void }) {
  return (
    <div className="mt-4 grid gap-4 rounded-2xl bg-animeo-bg p-4 sm:grid-cols-2">
      <div>
        <label htmlFor="safety-buffer" className="mb-1.5 block text-xs font-medium text-animeo-muted">Temps de sécurité entre RDV</label>
        <select id="safety-buffer" value={tourRun.safetyBufferMinutes} disabled={busy} onChange={(event) => onSave({ safetyBufferMinutes: Number(event.target.value) })} className="min-h-11 w-full rounded-xl border border-animeo-border bg-white px-3 text-sm font-bold text-animeo-dark">
          {[0, 5, 10, 15, 20, 30].map((minutes) => <option key={minutes} value={minutes}>{minutes === 0 ? "Aucun" : `${minutes} min`}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="optimization-preference" className="mb-1.5 block text-xs font-medium text-animeo-muted">Optimisation préférée</label>
        <select id="optimization-preference" value={tourRun.optimizationPreference} disabled={busy} onChange={(event) => onSave({ optimizationPreference: event.target.value as "TIME" | "DISTANCE" | "BALANCED" })} className="min-h-11 w-full rounded-xl border border-animeo-border bg-white px-3 text-sm font-bold text-animeo-dark">
          <option value="BALANCED">Équilibrée</option>
          <option value="TIME">Temps</option>
          <option value="DISTANCE">Distance</option>
        </select>
      </div>
      <div className="flex flex-wrap gap-4 sm:col-span-2">
        <label className="flex items-center gap-2 text-sm font-bold text-animeo-dark">
          <input type="checkbox" checked={tourRun.avoidTolls} disabled={busy} onChange={(event) => onSave({ avoidTolls: event.target.checked })} className="h-5 w-5 accent-animeo" />
          Éviter les péages
        </label>
        <label className="flex items-center gap-2 text-sm font-bold text-animeo-dark">
          <input type="checkbox" checked={tourRun.avoidHighways} disabled={busy} onChange={(event) => onSave({ avoidHighways: event.target.checked })} className="h-5 w-5 accent-animeo" />
          Éviter les autoroutes
        </label>
        <label className="flex items-center gap-2 text-sm font-bold text-animeo-dark">
          <input type="checkbox" checked={tourRun.avoidFerries} disabled={busy} onChange={(event) => onSave({ avoidFerries: event.target.checked })} className="h-5 w-5 accent-animeo" />
          Éviter les ferries
        </label>
      </div>
    </div>
  );
}
