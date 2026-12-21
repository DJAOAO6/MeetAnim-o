"use client";

import { useState } from "react";
import { inputClassName } from "@/components/settings/settings-fields";
import { MAX_APPOINTMENT_MINUTES, MIN_APPOINTMENT_MINUTES, isAppointmentDuration } from "@/data/durations";

/**
 * Durée d'un rendez-vous, tapée librement en minutes (demande de Loïc,
 * 2026-12-21 : pas de liste de durées suggérées). Elle arrive remplie avec
 * celle de la prestation. Une saisie en cours ou impossible reste dans le
 * champ sans changer le rendez-vous ; en le quittant, la dernière durée
 * valable revient.
 */
export function DurationInput({ id, value, onChange, label, className = "" }: { id?: string; value: number; onChange: (minutes: number) => void; /** Nom du champ, quand aucun libellé ne l'entoure. */ label?: string; className?: string }) {
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? String(value);
  return (
    <span className={`relative block ${className}`}>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={MIN_APPOINTMENT_MINUTES}
        max={MAX_APPOINTMENT_MINUTES}
        step={1}
        required
        aria-label={label}
        aria-invalid={typed !== null && !isAppointmentDuration(Number(typed)) || undefined}
        value={shown}
        onChange={(event) => {
          setTyped(event.target.value);
          const minutes = Number(event.target.value);
          if (event.target.value.trim() !== "" && isAppointmentDuration(minutes)) onChange(minutes);
        }}
        onBlur={() => setTyped(null)}
        className={`${inputClassName} pr-12`}
      />
      <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-animeo-muted">min</span>
    </span>
  );
}
