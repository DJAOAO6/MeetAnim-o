"use client";

import { useEffect, useState } from "react";
import { CalendarDays, CalendarOff, CalendarPlus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { SaveBar, SettingsBlock } from "@/components/settings/settings-blocks";
import { WeekHoursEditor } from "@/components/settings/week-hours-editor";
import type { AvailabilitySettings, ExceptionalClosure, ExceptionalOpening } from "@/data/settings";
import { closureHoursLabel, closureScopeLabels } from "@/data/settings";
import { ClosureForm, OpeningForm, newClosure, newOpening } from "@/components/availability/availability-manager";
import { AppointmentDurationCard } from "@/components/settings/appointment-duration-card";
import { openingModesLabel, upcomingOpenings } from "@/lib/availability-editing";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import { closureLastDay, formatClosurePeriod, formatDateId, toDateId, type AvailabilityMode } from "@/lib/availability-status";

type AvailabilitySettingsTabProps = {
  value: AvailabilitySettings;
  practiceMode: PracticeMode;
  saving?: boolean;
  onChange: (value: AvailabilitySettings, message: string) => void;
  /** Prévient la page quand des modifications attendent d'être enregistrées. */
  onDirtyChange?: (dirty: boolean) => void;
};


export function AvailabilitySettingsTab({ value, practiceMode, saving = false, onChange, onDirtyChange }: AvailabilitySettingsTabProps) {
  const practiced = { cabinet: hasCabinet(practiceMode), home: visitsHomes(practiceMode) };
  const [draft, setDraft] = useState(value);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  // La même fenêtre de fermeture que dans « Disponibilités » (décembre 2026) :
  // les jours d'abord, toute la journée par défaut.
  const [closureForm, setClosureForm] = useState<ExceptionalClosure | null>(null);
  const [openingForm, setOpeningForm] = useState<ExceptionalOpening | null>(null);
  const modes = (["cabinet", "home"] as AvailabilityMode[]).filter((mode) => practiced[mode === "cabinet" ? "cabinet" : "home"]);
  const todayId = toDateId(new Date());
  const closuresAhead = [...draft.closures].filter((item) => closureLastDay(item) >= todayId).sort((first, second) => first.date.localeCompare(second.date));
  const vacationsAhead = draft.vacations.filter((item) => item.endDate >= todayId);
  // Les ouvertures passées ne s'affichent plus.
  const openingsAhead = upcomingOpenings(draft.openings, toDateId(new Date()));

  function newClosureForPractice(): ExceptionalClosure {
    const closure = newClosure(modes[0] ?? "cabinet");
    return modes.length > 1 ? { ...closure, scope: "Tout fermer" } : closure;
  }

  function newOpeningForPractice(): ExceptionalOpening {
    return { ...newOpening(modes[0] ?? "cabinet"), ...practiced };
  }

  function saveClosure(closure: ExceptionalClosure) {
    setDraft((current) => ({
      ...current,
      closures: current.closures.some((item) => item.id === closure.id)
        ? current.closures.map((item) => (item.id === closure.id ? closure : item))
        : [...current.closures, closure],
    }));
    setClosureForm(null);
  }

  const untilFurtherNotice = (closure: ExceptionalClosure) => closureLastDay(closure) === "2999-12-31";
  const weekHasProblem = draft.days.some((day) => day.enabled && day.slots.some((slot) => slot.start >= slot.end));

  return (
    <div className="space-y-4">
      <SettingsBlock
        id="availability-week"
        icon={CalendarDays}
        title="Disponibilités habituelles"
        description={modes.length > 1 ? "Vos horaires de chaque semaine, au cabinet et à domicile." : "Vos horaires de chaque semaine."}
        action={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setClosureForm(newClosureForPractice())} icon={<CalendarOff aria-hidden="true" className="h-4 w-4" />}>Ajouter une fermeture</Button>
            <Button type="button" variant="secondary" onClick={() => setOpeningForm(newOpeningForPractice())} icon={<CalendarPlus aria-hidden="true" className="h-4 w-4" />}>Ouvrir exceptionnellement</Button>
          </div>
        }
      >
        <WeekHoursEditor days={draft.days} practiceMode={practiceMode} onChange={(update) => setDraft((current) => ({ ...current, days: update(current.days) }))} />
      </SettingsBlock>

      <SettingsBlock id="availability-exceptions" icon={CalendarOff} title="Fermetures et ouvertures exceptionnelles" description="Ce qui change un jour précis. Les rendez-vous déjà pris restent en place.">
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-animeo-dark"><CalendarOff aria-hidden="true" className="h-4 w-4 text-animeo" />Fermetures</h3>
            <div className="space-y-2">
              {closuresAhead.map((item) => (
                <ClosureRow
                  key={item.id}
                  title={untilFurtherNotice(item) ? `Fermé à partir du ${formatDateId(item.date)}, jusqu’à nouvel ordre` : `Fermé ${formatClosurePeriod(item)}`}
                  subtitle={`${item.reason || "Fermeture"} · ${modes.length > 1 ? `${closureScopeLabels[item.scope]}, ` : ""}${closureHoursLabel(item)}`}
                  onEdit={() => setClosureForm(item)}
                  onRemove={() => setDraft((current) => ({ ...current, closures: current.closures.filter((closureItem) => closureItem.id !== item.id) }))}
                />
              ))}
              {vacationsAhead.map((item) => <ClosureRow key={item.id} title={`Vacances du ${formatDateId(item.startDate)} au ${formatDateId(item.endDate)}`} subtitle={modes.length > 1 ? "Cabinet et domicile fermés" : "Aucune réservation possible"} onRemove={() => setDraft((current) => ({ ...current, vacations: current.vacations.filter((vacationItem) => vacationItem.id !== item.id) }))} />)}
              {closuresAhead.length === 0 && vacationsAhead.length === 0 ? <p className="rounded-lg bg-animeo-bg p-3 text-sm text-animeo-muted">Aucune fermeture programmée.</p> : null}
            </div>
          </div>
          <div>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-animeo-dark"><CalendarPlus aria-hidden="true" className="h-4 w-4 text-animeo" />Ouvertures exceptionnelles</h3>
            <div className="space-y-2">
              {openingsAhead.map((item) => <ClosureRow key={item.id} title={`Ouvert le ${formatDateId(item.date)}, de ${item.start} à ${item.end}`} subtitle={[modes.length > 1 ? openingModesLabel(item) : "", item.reason].filter(Boolean).join(" · ") || "En plus de vos horaires habituels"} onRemove={() => setDraft((current) => ({ ...current, openings: current.openings.filter((openingItem) => openingItem.id !== item.id) }))} />)}
              {openingsAhead.length === 0 ? <p className="rounded-lg bg-animeo-bg p-3 text-sm text-animeo-muted">Aucune ouverture prévue. Une ouverture l’emporte sur une fermeture le même jour.</p> : null}
            </div>
          </div>
        </div>
      </SettingsBlock>

      <AppointmentDurationCard draft={draft} homeVisits={practiced.home} onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))} />

      {closureForm ? <ClosureForm value={closureForm} modes={modes} onSave={saveClosure} onClose={() => setClosureForm(null)} /> : null}
      {openingForm ? <OpeningForm value={openingForm} practiceMode={practiceMode} onSave={(opening) => { setDraft((current) => ({ ...current, openings: [...current.openings, opening] })); setOpeningForm(null); }} onClose={() => setOpeningForm(null)} /> : null}

      <SaveBar
        dirty={dirty}
        saving={saving}
        disabled={weekHasProblem}
        type="button"
        label="Enregistrer les disponibilités"
        hint={weekHasProblem ? "Corrigez d’abord la plage dont l’heure de fin précède le début." : "Appliquées aussitôt à votre page de réservation. Les rendez-vous pris restent."}
        onCancel={() => setDraft(value)}
        onSave={() => onChange(draft, "Disponibilités enregistrées")}
      />
    </div>
  );
}

function ClosureRow({ title, subtitle, onEdit, onRemove }: { title: string; subtitle: string; onEdit?: () => void; onRemove: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-animeo-border p-3">
      <div className="min-w-0"><p className="text-sm font-semibold text-animeo-dark">{title}</p><p className="text-xs text-animeo-muted">{subtitle}</p></div>
      <div className="flex shrink-0 gap-1">
        {onEdit ? <IconButton variant="quiet" label={`Modifier : ${title}`} tooltip="Modifier" onClick={onEdit}><Pencil aria-hidden="true" className="h-5 w-5" /></IconButton> : null}
        <IconButton variant="danger" label={`Supprimer : ${title}`} onClick={onRemove} tooltipAlign="end"><Trash2 aria-hidden="true" className="h-5 w-5" /></IconButton>
      </div>
    </div>
  );
}
