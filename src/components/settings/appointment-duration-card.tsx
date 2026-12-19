"use client";

import { CalendarClock, Car, Clock, Coffee } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { SectionTitle, Toggle } from "@/components/settings/settings-fields";
import type { AvailabilitySettings } from "@/data/settings";
import { durationOptions } from "@/data/durations";
import { generateCandidateStarts } from "@/lib/booking-validation";

type Draft = Pick<AvailabilitySettings, "defaultAppointmentDuration" | "breakAfterAppointment" | "travelBuffer" | "slotInterval" | "allowMultipleSlotRequests">;

/** Une valeur déjà enregistrée hors liste reste proposée. */
function withCurrent(values: number[], current: number): number[] {
  return [...new Set([...values, current])].sort((first, second) => first - second);
}

function minutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
}

function clockLabel(time: string): string {
  const [hours, minutes] = time.split(":");
  return `${Number(hours)} h ${minutes}`;
}

/**
 * Les heures de début qu'un client verrait sur une matinée libre de 9 h à
 * 12 h, calculées comme sur la page de réservation.
 */
function previewStarts(draft: Draft): string[] {
  return generateCandidateStarts({ cabinet: [[9 * 60, 12 * 60]], home: [] }, "cabinet", draft.defaultAppointmentDuration, draft.slotInterval, draft.breakAfterAppointment);
}

function Choices({ label, icon, values, current, format, onPick }: { label: string; icon: ReactNode; values: number[]; current: number; format: (value: number) => string; onPick: (value: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 flex items-center gap-2 text-sm font-semibold text-animeo-dark">
        <span aria-hidden="true" className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-animeo-soft text-animeo">{icon}</span>
        {label}
      </legend>
      <div className="flex flex-wrap gap-2">
        {values.map((value) => {
          const selected = value === current;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              onClick={() => onPick(value)}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition ${selected ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border bg-animeo-surface text-animeo-dark hover:border-animeo-border-strong"}`}
            >
              {format(value)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * La durée des rendez-vous en quelques questions, avec un aperçu des heures
 * proposées aux clients (décembre 2026 : « trop difficile à comprendre »).
 * Regroupe l'ancienne carte « Temps de déplacement ».
 */
export function AppointmentDurationCard({ draft, homeVisits, onChange }: { draft: Draft; homeVisits: boolean; onChange: (patch: Partial<Draft>) => void }) {
  const duration = draft.defaultAppointmentDuration;
  const starts = previewStarts(draft);
  const total = duration + draft.breakAfterAppointment + (homeVisits ? draft.travelBuffer : 0);
  const share = (minutes: number) => `${Math.max(4, (minutes / total) * 100)}%`;

  return (
    <Card className="p-5 sm:p-6" data-testid="appointment-duration-card">
      <SectionTitle title="Durée des rendez-vous" description="Ces choix décident des heures proposées sur votre page de réservation et de la durée d’une nouvelle prestation. Chaque prestation et chaque rendez-vous restent modifiables." />
      <div className="space-y-6">
        <Choices label="Combien de temps dure une séance, en général ?" icon={<Clock className="h-4 w-4" />} values={durationOptions(duration)} current={duration} format={minutesLabel} onPick={(value) => onChange({ defaultAppointmentDuration: value })} />
        <Choices label="Une pause après chaque rendez-vous ?" icon={<Coffee className="h-4 w-4" />} values={withCurrent([0, 5, 10, 15, 30], draft.breakAfterAppointment)} current={draft.breakAfterAppointment} format={(value) => (value === 0 ? "Pas de pause" : `${value} min`)} onPick={(value) => onChange({ breakAfterAppointment: value })} />
        {homeVisits ? (
          <Choices label="Combien de temps pour aller au rendez-vous suivant, après une visite à domicile ?" icon={<Car className="h-4 w-4" />} values={withCurrent([0, 15, 30, 45, 60], draft.travelBuffer)} current={draft.travelBuffer} format={(value) => (value === 0 ? "Aucun" : `${value} min`)} onPick={(value) => onChange({ travelBuffer: value })} />
        ) : null}
        <Choices label="À quelles heures vos clients peuvent-ils commencer ?" icon={<CalendarClock className="h-4 w-4" />} values={withCurrent([0, 15, 30], draft.slotInterval)} current={draft.slotInterval} format={(value) => (value === 0 ? "Juste après le rendez-vous précédent" : `Toutes les ${value} min`)} onPick={(value) => onChange({ slotInterval: value })} />

        <div className="rounded-2xl bg-animeo-bg p-4" aria-live="polite">
          <p className="text-sm font-semibold text-animeo-dark">Un rendez-vous bloque {minutesLabel(total)} dans votre agenda</p>
          <div className="mt-2 flex h-8 overflow-hidden rounded-lg text-xs font-semibold" aria-hidden="true">
            <span className="flex items-center justify-center bg-animeo text-white" style={{ width: share(duration) }}>Séance {minutesLabel(duration)}</span>
            {draft.breakAfterAppointment > 0 ? <span className="flex items-center justify-center bg-animeo-soft text-animeo-dark" style={{ width: share(draft.breakAfterAppointment) }}>Pause</span> : null}
            {homeVisits && draft.travelBuffer > 0 ? <span className="flex items-center justify-center bg-animeo-border text-animeo-dark" style={{ width: share(draft.travelBuffer) }}>Trajet</span> : null}
          </div>
          {homeVisits && draft.travelBuffer > 0 ? <p className="mt-1 text-xs text-animeo-muted">Le trajet ne compte qu’après une visite à domicile.</p> : null}
          <p className="mt-4 text-sm font-semibold text-animeo-dark">Ce que voient vos clients sur une matinée libre, de 9 h à 12 h</p>
          <ul className="mt-2 flex flex-wrap gap-2" data-testid="duration-preview-starts">
            {starts.map((start) => <li key={start} className="rounded-full border border-animeo-border bg-animeo-surface px-3 py-1 text-sm text-animeo-dark">{clockLabel(start)}</li>)}
          </ul>
        </div>

        <div className="border-t border-animeo-border-soft pt-5">
          <Toggle checked={draft.allowMultipleSlotRequests ?? false} onChange={(checked) => onChange({ allowMultipleSlotRequests: checked })} label="Le client peut proposer plusieurs horaires" />
          <p className="mt-2 max-w-2xl text-xs text-animeo-muted">
            Sur votre page de réservation, le client peut cocher « Je suis disponible à plusieurs horaires » et en proposer jusqu’à 3. Ils restent réservés jusqu’à ce que vous reteniez l’un d’eux ; sans réponse, la demande expire après 72 h (ou 24 h avant le premier horaire).
          </p>
        </div>
      </div>
    </Card>
  );
}
