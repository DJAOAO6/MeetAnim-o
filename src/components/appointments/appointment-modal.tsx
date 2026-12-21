"use client";

import { moveConfirmCopy } from "@/components/appointments/appointment-labels";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import {
  AppointmentLocationSection,
  AppointmentOptionsSection,
  AppointmentServiceSection,
  ClientAnimalSection,
} from "@/components/appointments/appointment-form-sections";
import { AppointmentWhenSection } from "@/components/appointments/appointment-when-section";
import { AppointmentFooterSummary } from "@/components/appointments/appointment-footer-summary";
import { AppointmentLiveCard } from "@/components/appointments/appointment-live-card";
import { QuickCreateAnimal } from "@/components/appointments/quick-create-animal";
import { QuickCreateClient } from "@/components/appointments/quick-create-client";
import { useFreshClientDirectory } from "@/components/search/client-directory-context";
import {
  composeLocation,
  modeOf,
  useAppointmentDraft,
  visitDuration,
  visitLines,
  type AppointmentPlace,
} from "@/components/appointments/use-appointment-draft";
import { addAppointmentStopsAction } from "@/lib/tour-runs-actions";
import { checkGeographicWarningAction, type GeoWarning, type SaveAppointmentInput, type SaveVisitInput } from "@/lib/appointments-actions";
import { formatGeoWarningMessage } from "@/lib/tour-estimate";
import { notify } from "@/lib/notify";
import type { AppointmentPrefill, VisitOutcome } from "@/components/appointments/appointments-context";
import type { Appointment } from "@/data/appointments";
import type { ClientPickerAnimal, ClientPickerOption } from "@/data/clients";
import type { AvailabilitySettings, ServiceSettings } from "@/data/settings";
import type { PracticeMode } from "@/lib/practice-mode";
import { useConfirm } from "@/components/ui/confirm-provider";
import { deNom } from "@/lib/format";

/** « mercredi 9 décembre », pour dire d'où et vers où part un rendez-vous. */
function dayLabel(dateId: string): string {
  return new Date(`${dateId}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}

export type AppointmentModalContext = {
  services: ServiceSettings[];
  cabinetAddress: string;
  practiceMode: PracticeMode;
  reminderSummary: string;
  /** Horaires d'ouverture : la fenêtre propose les heures libres du jour choisi. */
  availability?: AvailabilitySettings;
};

/**
 * Création et modification d'un rendez-vous, en fenêtre centrée.
 *
 * Le parcours vise un cas précis : poser un rendez-vous pendant un appel
 * téléphonique. D'où trois partis pris — la recherche de client accepte le
 * téléphone et le nom de l'animal, un client ou un animal inconnu se crée
 * sans quitter la fenêtre, et le résumé du bas se relit à voix haute avant
 * de valider. Une colonne, dans l'ordre d'un appel : qui, quoi, quand, où.
 *
 * Le brouillon vit ici, au-dessus des sous-fenêtres de création rapide :
 * ouvrir « Créer un client » au milieu de la saisie ne perd donc rien.
 */
type AppointmentModalProps = {
  appointment?: Appointment;
  /** Duplication : les valeurs de départ viennent de ce rendez-vous, mais on en crée un nouveau. */
  template?: Appointment;
  defaultDate?: string;
  /** Créneau choisi dans la grille de l'agenda. */
  prefill?: AppointmentPrefill;
  context: AppointmentModalContext;
  onSave: (input: SaveAppointmentInput) => Promise<{ ok: boolean; error?: string; appointment?: Appointment }>;
  /** Plusieurs animaux cochés (chantier C6) : un rendez-vous par animal, enchaînés. */
  onSaveVisit?: (input: SaveVisitInput) => Promise<VisitOutcome>;
  onClose: () => void;
  /** Appelé après une création réussie, pour enchaîner (retour à la liste…). */
  onCreated?: () => void;
};

/**
 * L'annuaire des clients est relu à chaque ouverture, avant d'afficher le
 * formulaire (RGPD-08 : il ne part plus avec la page) : le client pré-rempli
 * et la recherche doivent voir les fiches créées entre-temps.
 */
export function AppointmentModal(props: AppointmentModalProps) {
  const { clients, fresh } = useFreshClientDirectory();
  if (!fresh) return null;
  return <AppointmentModalForm {...props} clients={clients} />;
}

function AppointmentModalForm({ appointment, template, defaultDate, prefill, context, clients, onSave, onSaveVisit, onClose, onCreated }: AppointmentModalProps & { clients: ClientPickerOption[] }) {
  const router = useRouter();
  const confirm = useConfirm();
  const { services, cabinetAddress, practiceMode, reminderSummary, availability } = context;
  const prefillClient = prefill?.clientId ? clients.find((client) => client.id === prefill.clientId) : undefined;
  const { draft, update, selectClient, clearClient, selectAnimal, selectService, selectPlace, useFreeformClient, setFreeformAnimal, toggleVisitAnimal, updateVisitLine, selectVisitLineService, moveVisitLine } = useAppointmentDraft({ appointment, template, defaultDate, prefill, prefillClient, services, practiceMode });
  // Plusieurs animaux à la suite : seulement à la création, et si la page sait enregistrer une visite.
  const canVisit = !appointment && Boolean(onSaveVisit);
  const lines = visitLines(draft);
  const isVisit = canVisit && lines.length > 1;
  const totalDuration = isVisit ? visitDuration(draft) : draft.duration;

  // Clients et animaux créés pendant la saisie : ils n'existent pas encore
  // dans la liste venue du serveur, qui ne sera rafraîchie qu'au prochain
  // rendu de la page.
  const [addedClients, setAddedClients] = useState<ClientPickerOption[]>([]);
  const [addedAnimals, setAddedAnimals] = useState<Record<string, ClientPickerAnimal[]>>({});

  const [creatingClient, setCreatingClient] = useState<string | null>(null);
  const [creatingAnimal, setCreatingAnimal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [geoWarnings, setGeoWarnings] = useState<GeoWarning[]>([]);

  const allClients = useMemo(() => {
    const merged = [...addedClients, ...clients];
    return merged.map((client) => {
      const extra = addedAnimals[client.id];
      return extra ? { ...client, animals: [...client.animals, ...extra] } : client;
    });
  }, [clients, addedClients, addedAnimals]);

  const selectedService = services.find((service) => service.name === draft.serviceName);

  /**
   * Avertissement d'incompatibilité géographique (refonte tournées, phase
   * 3.3) : purement indicatif, recalculé pendant la saisie pour que l'horaire
   * puisse encore être ajusté. Débounce léger, comme dans l'ancien
   * formulaire — cette logique est reprise telle quelle, pas réécrite.
   */
  useEffect(() => {
    if (draft.place === "cabinet" || draft.latitude === undefined || draft.longitude === undefined) {
      queueMicrotask(() => setGeoWarnings([]));
      return;
    }
    let cancelled = false;
    const timeout = setTimeout(() => {
      checkGeographicWarningAction({
        date: draft.date,
        start: draft.start,
        duration: totalDuration,
        mode: "home",
        latitude: draft.latitude,
        longitude: draft.longitude,
        excludeId: appointment?.id,
      })
        .then((warnings) => { if (!cancelled) setGeoWarnings(warnings); })
        .catch(() => { if (!cancelled) setGeoWarnings([]); });
    }, 400);
    return () => { cancelled = true; clearTimeout(timeout); };
  }, [draft.place, draft.date, draft.start, totalDuration, draft.latitude, draft.longitude, appointment?.id]);

  function buildInput(date: string): SaveAppointmentInput {
    return {
      id: appointment?.id,
      date,
      start: draft.start,
      duration: draft.duration,
      clientId: draft.clientId ?? null,
      clientName: draft.clientName.trim(),
      animalId: draft.animalId ?? null,
      animalName: draft.animalName.trim(),
      animalSpecies: draft.animalSpecies ?? null,
      serviceName: draft.serviceName.trim(),
      mode: modeOf(draft.place),
      location: composeLocation(draft),
      postalCode: draft.postalCode.trim() || undefined,
      city: draft.city.trim() || undefined,
      latitude: draft.latitude,
      longitude: draft.longitude,
      price: draft.price,
      status: draft.status,
      notes: draft.notes,
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Garde anti double-clic : le bouton est déjà désactivé, mais un envoi
    // au clavier peut partir pendant que React applique l'état.
    if (pending) return;

    if (!draft.clientName.trim()) { setError("Choisissez un client, ou créez-le depuis cette fenêtre."); return; }
    if (!draft.animalName.trim()) { setError("Choisissez un animal, ou ajoutez-en un pour ce client."); return; }
    if (!draft.serviceName.trim()) { setError("Choisissez une prestation."); return; }

    setError(null);

    // Demande de Loïc (2026-12-08) : un rendez-vous ne change pas de jour ni
    // d'heure sans confirmation, comme au glisser dans l'agenda.
    if (appointment && (draft.date !== appointment.date || draft.start !== appointment.start)) {
      const moved = await confirm({
        ...moveConfirmCopy(appointment.status),
        message: `${draft.animalName.trim()} (${draft.clientName.trim()})
Du ${dayLabel(appointment.date)} à ${appointment.start}
Au ${dayLabel(draft.date)} à ${draft.start}`,
        destructive: false,
      });
      if (!moved) return;
    }

    setPending(true);

    if (isVisit && onSaveVisit) {
      if (lines.some((line) => !line.serviceName.trim())) { setPending(false); setError("Choisissez une prestation pour chaque animal."); return; }
      const single = buildInput(draft.date);
      const visit = await onSaveVisit({
        date: single.date,
        start: single.start,
        clientId: single.clientId,
        clientName: single.clientName,
        mode: single.mode,
        location: single.location,
        postalCode: single.postalCode,
        city: single.city,
        latitude: single.latitude,
        longitude: single.longitude,
        status: single.status,
        notes: single.notes,
        items: lines.map((line) => ({ animalId: line.animalId ?? null, animalName: line.animalName.trim(), animalSpecies: line.animalSpecies ?? null, serviceName: line.serviceName.trim(), duration: line.duration, price: line.price })),
      });
      if (!visit.ok || !visit.appointments) {
        setPending(false);
        setError(visit.error ?? "Une erreur est survenue.");
        return;
      }
      if (draft.place === "tour" && draft.tourRunId) await attachToTourRun(draft.tourRunId, visit.appointments.map((created) => created.id));
      setPending(false);
      const dateId = draft.date;
      const names = visit.appointments.map((created) => created.animalName).join(", ");
      notify.success(`${visit.appointments.length} rendez-vous créés (${names})`, { action: { label: "Voir dans l’agenda", onClick: () => router.push(`/dashboard/agenda?date=${dateId}`) } });
      onCreated?.();
      onClose();
      return;
    }

    const result = await onSave(buildInput(draft.date));
    if (!result.ok) {
      setPending(false);
      setError(result.error ?? "Une erreur est survenue.");
      return;
    }

    // Rattachement à la tournée choisie, après coup : l'arrêt a besoin de
    // l'identifiant du rendez-vous, qui n'existe qu'une fois enregistré.
    if (draft.place === "tour" && draft.tourRunId && result.appointment) {
      await attachToTourRun(draft.tourRunId, [result.appointment.id]);
    }

    setPending(false);

    if (appointment) notify.success("Rendez-vous modifié");
    else {
      // Raccourci vers le jour du rendez-vous : l'agenda lit ?date= (déjà
      // ouvert, il s'y place sans recharger la page).
      const dateId = draft.date;
      notify.success("Rendez-vous créé", { action: { label: "Voir dans l’agenda", onClick: () => router.push(`/dashboard/agenda?date=${dateId}`) } });
    }

    onCreated?.();
    onClose();
  }

  const title = appointment ? `Modifier le rendez-vous ${deNom(appointment.animalName)}` : "Nouveau rendez-vous";

  return (
    <>
      <Modal
        title={title}
        description={appointment ? "Le créneau est revérifié à l’enregistrement." : undefined}
        onClose={onClose}
        size="md"
        aside={appointment ? undefined : <AppointmentLiveCard draft={draft} visit={isVisit ? lines : undefined} cabinetAddress={cabinetAddress} />}
        summary={<AppointmentFooterSummary draft={draft} visit={isVisit ? lines : undefined} />}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={onClose} data-cancel>Annuler</Button>
            <Button type="submit" form="appointment-form" disabled={pending} icon={pending ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Check aria-hidden="true" className="h-4 w-4" />}>
              {pending ? "Enregistrement…" : appointment ? "Enregistrer les modifications" : isVisit ? `Créer ${lines.length} rendez-vous` : "Créer le rendez-vous"}
            </Button>
          </>
        }
      >
        <form id="appointment-form" onSubmit={submit}>
          {error ? (
            <p role="alert" className="mb-5 rounded-lg bg-animeo-danger-soft px-4 py-3 text-sm font-medium text-animeo-danger">{error}</p>
          ) : null}

          <ClientAnimalSection
            draft={draft}
            clients={allClients}
            multiple={canVisit}
            onToggleAnimal={toggleVisitAnimal}
            onSelectClient={selectClient}
            onClearClient={clearClient}
            onSelectAnimal={selectAnimal}
            onCreateClient={(query) => setCreatingClient(query)}
            onCreateAnimal={() => setCreatingAnimal(true)}
            onUseWithoutFile={useFreeformClient}
            onFreeformAnimal={setFreeformAnimal}
          />

          <AppointmentServiceSection
            draft={draft}
            services={services}
            onSelectService={(service) => selectService(service, draft.place)}
            onUpdate={update}
            visit={canVisit ? { onUpdateLine: updateVisitLine, onSelectLineService: selectVisitLineService, onMoveLine: moveVisitLine } : undefined}
          />

          <AppointmentWhenSection
            date={draft.date}
            start={draft.start}
            duration={totalDuration}
            mode={draft.place === "cabinet" ? "cabinet" : "home"}
            availability={availability}
            original={appointment ? { date: appointment.date, start: appointment.start, duration: appointment.duration } : undefined}
            // Nouveau rendez-vous sans heure tracée dans l'agenda : la première
            // heure libre est choisie d'office (lot 2, A09).
            autoPick={!appointment && !template && !prefill?.start}
            onUpdate={update}
          />

          <AppointmentLocationSection
            draft={draft}
            cabinetAddress={cabinetAddress}
            practiceMode={practiceMode}
            onSelectPlace={(place: AppointmentPlace) => selectPlace(place, selectedService)}
            onUpdate={update}
          />

          {geoWarnings.length > 0 ? (
            <div className="grid gap-2 border-b border-animeo-border-soft py-5">
              {geoWarnings.map((warning) => (
                <p key={warning.direction} role="alert" className="rounded-lg bg-animeo-warning-soft px-3.5 py-2.5 text-sm font-medium text-animeo-warning">
                  {formatGeoWarningMessage(warning.direction, warning.neighborLabel, warning.travelMinutes, warning.gapMinutes)}
                </p>
              ))}
            </div>
          ) : null}

          <AppointmentOptionsSection draft={draft} reminderSummary={reminderSummary} onUpdate={update} />
        </form>
      </Modal>

      {creatingClient !== null ? (
        <QuickCreateClient
          initialQuery={creatingClient}
          onClose={() => setCreatingClient(null)}
          onPickExisting={(clientId) => {
            const existing = [...addedClients, ...clients].find((client) => client.id === clientId);
            if (!existing) return false;
            selectClient(existing);
            setCreatingClient(null);
            return true;
          }}
          onCreated={(client) => {
            setAddedClients((current) => [client, ...current]);
            selectClient(client);
            setCreatingClient(null);
            // Enchaînement naturel : un client tout neuf n'a pas d'animal, et
            // il en faut un pour le rendez-vous.
            setCreatingAnimal(true);
          }}
        />
      ) : null}

      {creatingAnimal && draft.clientId ? (
        <QuickCreateAnimal
          clientId={draft.clientId}
          clientName={draft.clientName}
          onClose={() => setCreatingAnimal(false)}
          onCreated={(animal) => {
            const clientId = draft.clientId!;
            setAddedAnimals((current) => ({ ...current, [clientId]: [...(current[clientId] ?? []), animal] }));
            // En création, il est coché : il rejoint les animaux déjà choisis.
            if (canVisit && draft.animalId) toggleVisitAnimal(animal);
            else selectAnimal(animal);
            setCreatingAnimal(false);
          }}
        />
      ) : null}
    </>
  );
}

/**
 * Rattachement à une tournée. Séparé de l'enregistrement du rendez-vous :
 * un rattachement qui échoue ne doit pas faire croire que le rendez-vous
 * n'existe pas — il existe, il est simplement à placer depuis l'écran
 * Tournées.
 */
export async function attachToTourRun(tourRunId: string, appointmentIds: string[]): Promise<void> {
  const result = await addAppointmentStopsAction({ tourRunId, appointmentIds });
  if (!result.ok) notify.warning("Rendez-vous créé, mais il n’a pas pu être ajouté à la tournée. Ajoutez-le depuis l’écran Tournées.");
}

