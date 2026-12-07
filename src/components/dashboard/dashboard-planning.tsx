"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AgendaEventPopover } from "@/components/agenda/agenda-event-popover";
import { useAppointments } from "@/components/appointments/appointments-context";
import { DashboardCard, DashboardEmptyState, dashboardHeaderButtonClassName } from "@/components/dashboard/dashboard-card";
import { Icon } from "@/components/ui/icon";
import { dateId, referenceDate } from "@/components/dashboard/dashboard-date";
import type { Appointment } from "@/data/appointments";
import { Button } from "@/components/ui/button";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import { Building2, Ellipsis, House } from "lucide-react";

export function DashboardPlanning() {
  const { appointments, saveAppointment, openNewAppointment } = useAppointments();
  const [selection, setSelection] = useState<{ appointment: Appointment; anchorRect: DOMRect } | null>(null);

  const todayAppointments = useMemo(() => {
    const todayId = dateId(referenceDate());
    return appointments
      .filter((appointment) => appointment.date === todayId && appointment.status !== "cancelled")
      .sort((first, second) => first.start.localeCompare(second.start));
  }, [appointments]);

  return (
    <DashboardCard
      icon="agenda"
      title="Planning du jour"
      // Le nombre de rendez-vous suit le titre ; la date est dans la carte
      // date et heure, en haut de page.
      count={todayAppointments.length > 0 ? { value: todayAppointments.length, label: "rendez-vous" } : undefined}
      action={<Link href="/dashboard/agenda" className={dashboardHeaderButtonClassName}><Icon name="agenda" className="h-4 w-4" />Ouvrir l’agenda</Link>}
    >
      {todayAppointments.length > 0 ? (
        <ol className="-mx-[var(--dashboard-card-padding)] divide-y divide-animeo-border-soft border-t border-animeo-border-soft">
          {todayAppointments.map((appointment) => (
            <TimelineRow
              key={appointment.id}
              appointment={appointment}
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

/**
 * Où a lieu le rendez-vous, dit deux fois : une icône pour le repérer d'un
 * coup d'œil, puis un point de couleur et le mot (retour de Loïc : l'icône
 * seule ne suffisait pas, le texte seul faisait trop de texte).
 */
const placeStyles = {
  cabinet: { label: "Cabinet", Icon: Building2, tile: "bg-animeo-soft text-animeo", dot: "bg-animeo" },
  home: { label: "Domicile", Icon: House, tile: "bg-animeo-info-soft text-animeo-home-text", dot: "bg-animeo-home" },
} as const;

function TimelineRow({ appointment, onSelect }: {
  appointment: Appointment;
  onSelect: (appointment: Appointment, anchorRect: DOMRect) => void;
}) {
  const isHomeVisit = appointment.mode === "home";
  const place = placeStyles[isHomeVisit ? "home" : "cabinet"];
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
    <li>
      <div
        ref={rowRef}
        role="button"
        tabIndex={0}
        onClick={handleSelect}
        onKeyDown={handleKeyDown}
        aria-label={`Voir le rendez-vous de ${appointment.animalName}${appointment.animalSpecies ? ` (${appointment.animalSpecies.toLocaleLowerCase("fr-FR")})` : ""} à ${appointment.start}, ${place.label.toLocaleLowerCase("fr-FR")}`}
        className="flex min-h-14 cursor-pointer items-center gap-3 px-[var(--dashboard-card-padding)] py-2.5 outline-none transition hover:bg-animeo-bg focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-animeo-dark sm:gap-4"
      >
        <span className="w-11 shrink-0 text-sm font-medium tabular-nums text-animeo-dark">{appointment.start}</span>
        <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${place.tile}`}>
          <place.Icon className="h-4 w-4" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-animeo-dark">
            {/* L'espèce, silhouette et nom (lot 2, demande de Loïc). */}
            <SpeciesGlyph species={appointment.animalSpecies} className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {appointment.animalName}
              {appointment.animalSpecies ? <span className="font-normal text-animeo-dark"> ({appointment.animalSpecies.toLocaleLowerCase("fr-FR")})</span> : null}
              <span className="font-normal text-animeo-muted"> · {appointment.clientName}</span>
            </span>
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-animeo-muted">
            {/* Sur téléphone, le point et le mot du lieu passent sous le nom :
                la colonne de droite n'a pas la place. */}
            <span aria-hidden="true" className="flex shrink-0 items-center gap-1.5 sm:hidden">
              <span className={`h-1.5 w-1.5 rounded-full ${place.dot}`} />
              {place.label}
              <span>·</span>
            </span>
            <span className="truncate">
              {[appointment.serviceName, `${appointment.duration} min`, isHomeVisit ? appointment.location : null].filter(Boolean).join(" · ")}
            </span>
          </span>
        </span>
        <span aria-hidden="true" className="hidden shrink-0 items-center gap-1.5 text-xs text-animeo-muted sm:flex sm:w-20">
          <span className={`h-1.5 w-1.5 rounded-full ${place.dot}`} />
          {place.label}
        </span>
        <Ellipsis aria-hidden="true" className="h-4 w-4 shrink-0 text-animeo-muted" />
      </div>
    </li>
  );
}
