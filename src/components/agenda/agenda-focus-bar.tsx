"use client";

import { ChevronLeft, PawPrint } from "lucide-react";
import type { Appointment } from "@/data/appointments";
import { statusBadgeOf } from "@/components/appointments/appointment-status";
import { Button } from "@/components/ui/button";
import { SpeciesAvatar } from "@/components/ui/species-avatar";
import { capitalizeFirst } from "@/lib/format";
import { choiceRankLabel } from "@/lib/slot-requests";
import { minutesToTime, timeToMinutes } from "@/lib/booking-validation";

function shortDay(dateId: string): string {
  const [year, month, day] = dateId.split("-").map(Number);
  return capitalizeFirst(new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "short" }).format(new Date(year, month - 1, day, 12)));
}

/**
 * Rendez-vous ouvert depuis « Voir sur l'agenda » (chantier 8, maquettes 5
 * et 9) : rappelé en haut de l'agenda tant que l'adresse porte `?rdv=`, avec
 * le chemin du retour vers la liste.
 */
export function AgendaFocusBar({ appointment, slot, onChooseSlot, onBackToList, onOpenRecord }: {
  appointment: Appointment;
  /** Horaire entouré : le premier proposé pour une demande à plusieurs horaires. */
  slot: { date: string; start: string; rank?: number; count?: number };
  /** Passe d'un horaire proposé à l'autre sans revenir à la demande. */
  onChooseSlot: (rank: number) => void;
  onBackToList: () => void;
  onOpenRecord: () => void;
}) {
  const choices = slot.count && slot.count > 1 ? [...(appointment.slotOptions ?? [])].sort((a, b) => a.rank - b.rank) : [];
  const tone = statusBadgeOf(appointment);
  const end = minutesToTime(timeToMinutes(slot.start) + appointment.duration);
  const when = [
    shortDay(slot.date),
    `${slot.start} – ${end}`,
    appointment.mode === "cabinet" ? "Cabinet" : "Domicile",
    ...(slot.count && slot.count > 1 ? [`choix ${slot.rank} sur ${slot.count}`] : []),
  ].join(" · ");

  // Avec les trois choix, la barre ne tient sur une ligne que sur grand écran.
  const row = choices.length > 0 ? "@min-[68rem]:flex-row @min-[68rem]:items-center" : "@min-[44rem]:flex-row @min-[44rem]:items-center";

  return (
    <section
      aria-label={`Rendez-vous affiché : ${appointment.animalName}`}
      data-testid="agenda-focus-bar"
      className="@container mb-4 scroll-mt-[var(--content-top)] rounded-[var(--theme-card-radius,18px)] border-2 border-animeo-accent bg-animeo-surface p-3 sm:px-4"
    >
      <div className={`flex flex-col gap-3 ${row}`}>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <SpeciesAvatar species={appointment.animalSpecies} photo={appointment.animalPhoto} size={44} />
          <div className="min-w-0">
            <p className="font-bold text-animeo-dark [overflow-wrap:anywhere]">{appointment.animalName} · {appointment.clientName}</p>
            <p className="text-sm tabular-nums text-animeo-muted [overflow-wrap:anywhere]">{when}</p>
          </div>
        </div>
        <span className={`inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-extrabold ${tone.chip}`}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
          {tone.label}
        </span>
        {choices.length > 0 ? (
          <div role="group" aria-label="Horaires proposés" className="flex gap-1 rounded-xl bg-animeo-bg p-1">
            {choices.map((choice) => (
              <button
                key={choice.id}
                type="button"
                aria-pressed={choice.rank === slot.rank}
                aria-label={`${choiceRankLabel(choice.rank)} : ${shortDay(choice.date)} à ${choice.start}`}
                onClick={() => onChooseSlot(choice.rank)}
                className={`min-h-11 flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-animeo ${choice.rank === slot.rank ? "bg-animeo-surface text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`}
              >
                {choiceRankLabel(choice.rank)}
              </button>
            ))}
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-2 @min-[44rem]:flex">
          <Button type="button" variant="secondary" onClick={onBackToList} icon={<ChevronLeft aria-hidden="true" className="h-4 w-4" />} className="whitespace-nowrap">
            Retour à la liste
          </Button>
          {appointment.clientId && appointment.animalId ? (
            <Button type="button" onClick={onOpenRecord} icon={<PawPrint aria-hidden="true" className="h-4 w-4" />} className="whitespace-nowrap" aria-label={`Ouvrir la fiche de l’animal : ${appointment.animalName}`}>
              Ouvrir la fiche
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
