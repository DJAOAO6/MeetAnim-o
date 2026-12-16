"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { inputClassName } from "@/components/settings/settings-fields";
import { TourRunEndpointPicker, type EndpointValue } from "@/components/tours/tour-run-endpoint-picker";
import { createTourRunAction } from "@/lib/tour-runs-actions";
import { findTourPatternForDateAction, type TourPatternMatch } from "@/lib/tours-actions";
import { formatFrenchDate } from "@/lib/format";
import { notify } from "@/lib/notify";
import type { SavedPlaceView } from "@/lib/tour-runs";
import { DateInput, TimeInput } from "@/components/ui/date-time-input";

type NewTourDayModalProps = {
  defaultDateId: string;
  savedPlaces: SavedPlaceView[];
  departureKnown: boolean;
  departureLabel: string;
  onClose: () => void;
  onCreated: (dateId: string) => void;
};

function cabinetEndpoint(): EndpointValue {
  return { type: "CABINET", savedPlaceId: null, address: null, latitude: null, longitude: null, label: null };
}

function sameAsStartEndpoint(): EndpointValue {
  return { type: "SAME_AS_START", savedPlaceId: null, address: null, latitude: null, longitude: null, label: null };
}

function defaultNameFor(dateId: string): string {
  return `Tournée du ${formatFrenchDate(new Date(`${dateId}T00:00:00.000Z`))}`;
}

/**
 * Unification des tournées, phase 2 : point de création unique pour une
 * journée — la date est le premier champ (contrairement au formulaire
 * interne de TourRunEditor, où elle vient d'ailleurs). Si la date choisie
 * correspond à un motif actif, propose de reprendre ses réglages sans
 * jamais les appliquer automatiquement.
 */
export function NewTourDayModal({ defaultDateId, savedPlaces, departureKnown, departureLabel, onClose, onCreated }: NewTourDayModalProps) {
  const [dateId, setDateId] = useState(defaultDateId);
  const [name, setName] = useState(() => defaultNameFor(defaultDateId));
  const [departureTime, setDepartureTime] = useState("09:00");
  const [start, setStart] = useState<EndpointValue>(cabinetEndpoint());
  const [end, setEnd] = useState<EndpointValue>(sameAsStartEndpoint());
  const [matchedPattern, setMatchedPattern] = useState<TourPatternMatch | null>(null);
  // Comparé à `dateId` plutôt qu'un simple booléen réinitialisé dans l'effet
  // ci-dessous : redevient naturellement faux dès que la date change, sans
  // setState synchrone dans le corps de l'effet (règle react-hooks/set-state-in-effect).
  const [appliedForDateId, setAppliedForDateId] = useState<string | null>(null);
  const patternApplied = appliedForDateId === dateId;
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateId)) {
      queueMicrotask(() => setMatchedPattern(null));
      return;
    }
    let cancelled = false;
    findTourPatternForDateAction(dateId).then((match) => {
      if (!cancelled) setMatchedPattern(match);
    });
    return () => {
      cancelled = true;
    };
  }, [dateId]);

  function applyPattern() {
    if (!matchedPattern) return;
    setName(matchedPattern.name);
    setDepartureTime(matchedPattern.startTime);
    setStart(
      matchedPattern.startType === "Cabinet"
        ? cabinetEndpoint()
        : { type: "CUSTOM", savedPlaceId: null, address: matchedPattern.startAddress, latitude: matchedPattern.startLatitude, longitude: matchedPattern.startLongitude, label: matchedPattern.startAddress },
    );
    setAppliedForDateId(dateId);
  }

  async function submit() {
    if (!name.trim() || !dateId) return;
    setSubmitting(true);
    const result = await createTourRunAction({ name: name.trim(), dateId, departureTime, start, end });
    setSubmitting(false);
    if (!result.ok) {
      notify.error(result.error);
      return;
    }
    notify.success("Journée créée.");
    onCreated(dateId);
  }

  return (
    <Modal
      title="Nouvelle journée"
      onClose={onClose}
      size="md"
      footer={
        <>
          <Button variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
          <Button onClick={submit} disabled={submitting || !name.trim()}>
            {submitting ? "Création…" : "Créer la journée"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
          <div>
            <label htmlFor="new-tour-day-date" className="mb-2 block text-sm font-bold text-animeo-dark">Date</label>
            <DateInput id="new-tour-day-date" value={dateId} onChange={(event) => setDateId(event.target.value)} className={inputClassName} />
          </div>

          {matchedPattern && !patternApplied ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-animeo pl-3 text-sm text-animeo-dark">
              <p>Cette date correspond au motif « {matchedPattern.name} ».</p>
              <Button type="button" variant="secondary" size="sm" onClick={applyPattern}>Reprendre ses réglages</Button>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <div>
            <label htmlFor="new-tour-day-name" className="mb-2 block text-sm font-bold text-animeo-dark">Nom</label>
            <input id="new-tour-day-name" type="text" value={name} onChange={(event) => setName(event.target.value)} className={inputClassName} />
          </div>
          <div>
            <label htmlFor="new-tour-day-departure" className="mb-2 block text-sm font-bold text-animeo-dark">Heure de départ</label>
            <TimeInput id="new-tour-day-departure" value={departureTime} onChange={(event) => setDepartureTime(event.target.value)} className={inputClassName} />
          </div>
          </div>
          <TourRunEndpointPicker label="Départ" value={start} onChange={setStart} savedPlaces={savedPlaces} departureKnown={departureKnown} departureLabel={departureLabel} />
          <TourRunEndpointPicker label="Arrivée" value={end} onChange={setEnd} savedPlaces={savedPlaces} departureKnown={departureKnown} departureLabel={departureLabel} allowMirrorStart />
        </div>

    </Modal>
  );
}
