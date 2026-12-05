"use client";

import { formatEuros } from "@/lib/format";
import { minutesToTime, timeToMinutes } from "@/lib/booking-validation";
import type { AppointmentDraft, VisitLine } from "@/components/appointments/use-appointment-draft";

const placeLabels = { cabinet: "Cabinet", home: "Domicile", tour: "Tournée" } as const;

/**
 * Résumé du rendez-vous, dans le bas de la fenêtre, mis à jour à chaque
 * choix. Il remplace l'ancien aperçu de droite : on relit à voix haute
 * « donc Rex, lundi 7 à 9 h au cabinet » au moment de valider, là où se
 * trouve le bouton. Ce qui manque est dit manquant.
 */
export function AppointmentFooterSummary({ draft, visit }: { draft: AppointmentDraft; visit?: VisitLine[] }) {
  const totalDuration = visit ? visit.reduce((total, line) => total + line.duration, 0) : draft.duration;
  const totalPrice = visit ? visit.reduce((total, line) => total + line.price, 0) : draft.price;
  const animals = visit ? visit.map((line) => line.animalName).join(", ") : draft.animalName;
  const end = draft.start ? minutesToTime(timeToMinutes(draft.start) + totalDuration) : "";

  return (
    <aside aria-label="Aperçu du rendez-vous" className="min-w-0 text-sm">
      <p className="truncate text-animeo-dark">
        {animals ? <span className="font-semibold">{animals}</span> : <span className="text-animeo-muted">Aucun animal choisi</span>}
        <span aria-hidden="true" className="text-animeo-muted"> · </span>
        {draft.clientName ? <span>{draft.clientName}</span> : <span className="text-animeo-muted">Aucun client choisi</span>}
      </p>
      <p className="truncate text-animeo-muted">
        {formatShortDate(draft.date)}
        {draft.start ? ` · ${draft.start} → ${end}` : ""}
        {` · ${placeLabels[draft.place]} · ${formatEuros(totalPrice)}`}
      </p>
    </aside>
  );
}

function formatShortDate(dateId: string): string {
  const [year, month, day] = dateId.split("-").map(Number);
  if (!year || !month || !day) return "Date à choisir";
  return new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short" }).format(new Date(year, month - 1, day, 12));
}
