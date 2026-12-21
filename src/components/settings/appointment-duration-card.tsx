"use client";

import { CalendarClock, Car, Clock, Coffee } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Toggle } from "@/components/settings/settings-fields";
import { SettingsBlock } from "@/components/settings/settings-blocks";
import type { AvailabilitySettings } from "@/data/settings";
import { generateCandidateStarts } from "@/lib/booking-validation";

type Draft = Pick<AvailabilitySettings, "defaultAppointmentDuration" | "breakAfterAppointment" | "travelBuffer" | "slotInterval" | "allowMultipleSlotRequests">;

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

/**
 * Une durée tapée librement par le pro, en minutes (décembre 2026 : « laisse
 * le pro choisir lui-même plutôt que d'en suggérer 40 »).
 */
function MinutesQuestion({ id, label, icon, value, min, max, prefix, hint, onChange }: { id: string; label: string; icon: ReactNode; value: number; min: number; max: number; prefix?: string; hint?: string; onChange: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : String(value);
  const number = Number(shown);
  const invalid = shown.trim() === "" || !Number.isInteger(number) || number < min || number > max;
  return (
    <div>
      <label htmlFor={id} className="mb-2 flex items-center gap-2 text-sm font-semibold text-animeo-dark">
        <span aria-hidden="true" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo">{icon}</span>
        {label}
      </label>
      <div className="flex items-center gap-2 text-sm text-animeo-dark">
        {prefix ? <span>{prefix}</span> : null}
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={shown}
          aria-invalid={invalid}
          aria-describedby={hint || invalid ? `${id}-hint` : undefined}
          onFocus={() => { setText(String(value)); setFocused(true); }}
          onBlur={() => setFocused(false)}
          onChange={(event) => {
            setText(event.target.value);
            const next = Number(event.target.value);
            if (event.target.value.trim() !== "" && Number.isInteger(next) && next >= min && next <= max) onChange(next);
          }}
          className={`min-h-11 w-24 rounded-xl border bg-animeo-surface px-3 text-right text-sm font-medium text-animeo-dark outline-none focus:ring-2 focus:ring-animeo/30 ${invalid ? "border-animeo-danger" : "border-animeo-border focus:border-animeo"}`}
        />
        <span>minutes</span>
      </div>
      {invalid ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-animeo-danger">Entre {min} et {max} minutes.</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-animeo-muted">{hint}</p>
      ) : null}
    </div>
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
    <SettingsBlock icon={Clock} title="Durée des rendez-vous" description="Ces choix décident des heures proposées à vos clients. Quatre réglages différents : la séance, la pause, le trajet et l’heure de départ." testId="appointment-duration-card">
      <div className="space-y-6">
        <MinutesQuestion id="duration-session" label="Combien de temps dure une séance, en général ?" icon={<Clock className="h-4 w-4" />} value={duration} min={5} max={480} hint={`Soit ${minutesLabel(duration)}. C’est la durée d’une nouvelle prestation ; chaque prestation garde ensuite la sienne.`} onChange={(value) => onChange({ defaultAppointmentDuration: value })} />
        <MinutesQuestion id="duration-break" label="Une pause après chaque rendez-vous ?" icon={<Coffee className="h-4 w-4" />} value={draft.breakAfterAppointment} min={0} max={60} hint="Temps bloqué après la séance, au cabinet comme à domicile. 0 si vous n’en voulez pas." onChange={(value) => onChange({ breakAfterAppointment: value })} />
        {homeVisits ? (
          <MinutesQuestion id="duration-travel" label="Combien de temps pour aller au rendez-vous suivant, après une visite à domicile ?" icon={<Car className="h-4 w-4" />} value={draft.travelBuffer} min={0} max={240} hint="S’ajoute à la pause, après une visite à domicile seulement. 0 si vous n’en voulez pas." onChange={(value) => onChange({ travelBuffer: value })} />
        ) : null}
        <MinutesQuestion id="duration-interval" label="À quelles heures vos clients peuvent-ils commencer ?" icon={<CalendarClock className="h-4 w-4" />} value={draft.slotInterval} min={0} max={240} prefix="Toutes les" hint="L’écart entre deux heures proposées, pas la durée de la séance. 0 : juste après le rendez-vous précédent." onChange={(value) => onChange({ slotInterval: value })} />

        <div className="rounded-2xl bg-animeo-bg p-4" aria-live="polite">
          <p className="text-sm font-semibold text-animeo-dark">Un rendez-vous bloque {minutesLabel(total)} dans votre agenda</p>
          <div className="mt-2 flex h-8 overflow-hidden rounded-lg text-xs font-semibold" aria-hidden="true">
            <span className="flex items-center justify-center bg-animeo text-white" style={{ width: share(duration) }}>Séance {minutesLabel(duration)}</span>
            {draft.breakAfterAppointment > 0 ? <span className="flex min-w-12 items-center justify-center bg-animeo-soft text-animeo-dark" style={{ width: share(draft.breakAfterAppointment) }}>Pause</span> : null}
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
    </SettingsBlock>
  );
}
