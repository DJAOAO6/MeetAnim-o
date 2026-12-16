"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatEuros } from "@/lib/format";
import type { MapClient } from "@/data/tours";
import type { ServiceSettings } from "@/data/settings";
import { Modal, ModalMoreOptions } from "@/components/ui/modal";
import { Field, inputClassName, textareaClassName } from "@/components/settings/settings-fields";
import { Check } from "lucide-react";
import { TimeInput } from "@/components/ui/date-time-input";


export type ClientAppointmentInput = {
  serviceId: string;
  serviceName: string;
  start: string;
  duration: number;
  price: number;
  notes: string;
};

type TourRunAddClientAppointmentModalProps = {
  client: MapClient;
  services: ServiceSettings[];
  // Première heure libre estimée après le dernier arrêt (départ si aucun
  // arrêt) — une proposition, jamais imposée : la vraie validation du
  // créneau reste entièrement celle de saveAppointmentAction (conflit,
  // tampon de trajet), pas recalculée ici.
  suggestedStart: string | null;
  submitting: boolean;
  error: string | null;
  onSubmit: (input: ClientAppointmentInput) => void;
  onClose: () => void;
};

/**
 * Phase 3 bis (suite) : "ajouter à cette journée" depuis un client de la
 * carte crée un vrai rendez-vous à domicile — via l'action serveur de
 * création existante (mêmes contrôles de conflit/tampon), jamais un arrêt
 * manuel sans rendez-vous. Ce formulaire ne fait que rassembler les champs
 * qu'aucune autre source ne connaît déjà (prestation, heure, durée, prix).
 */
export function TourRunAddClientAppointmentModal({ client, services, suggestedStart, submitting, error, onSubmit, onClose }: TourRunAddClientAppointmentModalProps) {
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const selectedService = services.find((service) => service.id === serviceId) ?? null;
  const [start, setStart] = useState(suggestedStart ?? "09:00");
  const [duration, setDuration] = useState(selectedService?.duration ?? 30);
  const [price, setPrice] = useState(selectedService?.homePrice ?? 0);
  const [notes, setNotes] = useState("");

  function selectService(id: string) {
    setServiceId(id);
    const service = services.find((candidate) => candidate.id === id);
    if (service) {
      setDuration(service.duration);
      setPrice(service.homePrice);
    }
  }

  function submit() {
    if (!selectedService || !start) return;
    onSubmit({ serviceId: selectedService.id, serviceName: selectedService.name, start, duration, price, notes });
  }

  return (
    <Modal
      title="Nouveau rendez-vous"
      meta={<>{client.animalName} · {client.ownerName} · à domicile, ce jour</>}
      description="Un rendez-vous à domicile, ajouté à cette tournée."
      onClose={onClose}
      onSubmit={(event) => { event.preventDefault(); submit(); }}
      size="md"
      summary={selectedService ? (
        <p className="truncate text-sm text-animeo-muted">
          <span className="font-semibold text-animeo-dark">{client.animalName}</span> · {selectedService.name} · <span className="tabular-nums">{start}</span> · {duration} min · {formatEuros(price)}
        </p>
      ) : null}
      footer={
        <>
          <Button type="button" variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
          {services.length > 0 ? (
            <Button type="submit" disabled={!selectedService || !start || submitting} icon={<Check aria-hidden="true" className="h-4 w-4" />}>
              {submitting ? "Ajout…" : "Ajouter à la tournée"}
            </Button>
          ) : null}
        </>
      }
    >
      {services.length === 0 ? (
        <p className="text-sm text-animeo-muted">Aucune prestation à domicile n’est active pour l’instant. Configurez-en une dans Paramètres, Prestations.</p>
      ) : (
        <div className="grid gap-4">
          {error ? <p role="alert" className="rounded-md bg-animeo-danger-soft px-3 py-2.5 text-sm font-medium text-animeo-danger">{error}</p> : null}
          <Field label="Prestation">
            <select value={serviceId} onChange={(event) => selectService(event.target.value)} className={inputClassName}>
              {services.map((service) => <option key={service.id} value={service.id}>{service.name} — {formatEuros(service.homePrice)}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Heure">
              <TimeInput value={start} onChange={(event) => setStart(event.target.value)} className={`${inputClassName} tabular-nums`} />
            </Field>
            <Field label="Durée (min)">
              <input type="number" min={5} step={5} value={duration} onChange={(event) => setDuration(Number(event.target.value))} className={inputClassName} />
            </Field>
            <Field label="Prix (€)">
              <input type="number" min={0} step={1} value={price} onChange={(event) => setPrice(Number(event.target.value))} className={inputClassName} />
            </Field>
          </div>
          <ModalMoreOptions id="tour-client-appointment-options" hint="Notes" defaultOpen={Boolean(notes)}>
            <Field label="Notes">
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} className={textareaClassName} />
            </Field>
          </ModalMoreOptions>
        </div>
      )}
    </Modal>
  );
}
