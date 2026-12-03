"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AgendaEventPopover } from "@/components/agenda/agenda-event-popover";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useDashboardTheme } from "@/components/theme/dashboard-theme-provider";
import { DashboardCard, DashboardEmptyState } from "@/components/dashboard/dashboard-card";
import { Icon } from "@/components/ui/icon";
import { resolveSpeciesColor } from "@/data/species";
import { dateId, referenceDate } from "@/components/dashboard/dashboard-date";
import type { Appointment } from "@/data/appointments";
import { Button } from "@/components/ui/button";
import { Ellipsis } from "lucide-react";

export function DashboardPlanning() {
  const { appointments, saveAppointment, openNewAppointment } = useAppointments();
  const { theme } = useDashboardTheme();
  const [selection, setSelection] = useState<{ appointment: Appointment; anchorRect: DOMRect } | null>(null);

  const todayAppointments = useMemo(() => {
    const todayId = dateId(referenceDate());
    return appointments
      .filter((appointment) => appointment.date === todayId && appointment.status !== "cancelled")
      .sort((first, second) => first.start.localeCompare(second.start));
  }, [appointments]);

  // La date est déjà dans le bonjour, juste au-dessus : le sous-titre dit
  // plutôt combien de rendez-vous attendent dans la journée.
  const countLabel = todayAppointments.length === 0 ? null : `${todayAppointments.length} rendez-vous`;

  return (
    <DashboardCard
      icon="calendar"
      title="Planning du jour"
      subtitle={countLabel ?? undefined}
      action={
        <Link href="/dashboard/agenda" className="flex min-h-9 items-center gap-1 text-sm font-extrabold text-animeo transition hover:text-animeo-dark">
          Voir l’agenda complet
          <Icon name="arrow" className="h-4 w-4" />
        </Link>
      }
    >
      {todayAppointments.length > 0 ? (
        <ol className="relative space-y-0">
          {todayAppointments.map((appointment, index) => (
            <TimelineRow
              key={appointment.id}
              appointment={appointment}
              isLast={index === todayAppointments.length - 1}
              color={appointment.animalSpecies ? resolveSpeciesColor(theme.speciesColors, appointment.animalSpecies) : "#7c8b90"}
              onSelect={(selectedAppointment, anchorRect) => setSelection({ appointment: selectedAppointment, anchorRect })}
            />
          ))}
        </ol>
      ) : (
        <DashboardEmptyState
          title="Aucun rendez-vous aujourd’hui"
          message="Votre journée est libre pour le moment."
          action={
            <Button type="button" variant="secondary" onClick={() => openNewAppointment()} icon={<Icon name="calendarPlus" className="h-4 w-4" />}>
              Nouveau rendez-vous
            </Button>
          }
        />
      )}

      {selection ? (
        <AgendaEventPopover
          key={selection.appointment.id}
          appointment={selection.appointment}
          anchorRect={selection.anchorRect}
          onSave={saveAppointment}
          onClose={() => setSelection(null)}
        />
      ) : null}
    </DashboardCard>
  );
}

function TimelineRow({ appointment, isLast, color, onSelect }: {
  appointment: Appointment;
  isLast: boolean;
  color: string;
  onSelect: (appointment: Appointment, anchorRect: DOMRect) => void;
}) {
  const isHomeVisit = appointment.mode === "home";
  const rowRef = useRef<HTMLDivElement>(null);

  function handleSelect() {
    if (!rowRef.current) return;
    onSelect(appointment, rowRef.current.getBoundingClientRect());
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleSelect();
    }
  }

  return (
    <li className="flex gap-4">
      <div className="flex w-16 shrink-0 flex-col items-center pt-1">
        <span className="text-sm font-black text-animeo-dark">{appointment.start}</span>
        <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        {!isLast ? <span className="mt-1 w-px flex-1 bg-animeo-border-soft" /> : null}
      </div>
      <div
        ref={rowRef}
        role="button"
        tabIndex={0}
        onClick={handleSelect}
        onKeyDown={handleKeyDown}
        aria-label={`Voir le rendez-vous de ${appointment.animalName} à ${appointment.start}`}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-2xl px-2 pb-6 outline-none transition hover:bg-animeo-bg focus-visible:ring-2 focus-visible:ring-animeo-dark"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-lg" style={{ backgroundColor: `color-mix(in srgb, ${color} 18%, white)`, color }}>
          <Icon name="paw" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-extrabold text-animeo-dark">{appointment.animalName}</p>
            {appointment.animalSpecies ? <span className="text-xs font-bold text-animeo-muted">· {appointment.animalSpecies}</span> : null}
          </div>
          <p className="truncate text-sm text-animeo-muted">{appointment.clientName}</p>
          {isHomeVisit ? (
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-animeo-muted">
              <Icon name="map" className="h-3 w-3 shrink-0" />
              {appointment.location}
            </p>
          ) : null}
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-extrabold ${isHomeVisit ? "bg-animeo-warning-soft text-animeo-warning" : "bg-animeo-soft text-animeo-dark"}`}>
          {isHomeVisit ? "Domicile" : "Cabinet"}
        </span>
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-animeo-muted">
          <Ellipsis aria-hidden="true" className="h-5 w-5" />
        </span>
      </div>
    </li>
  );
}

