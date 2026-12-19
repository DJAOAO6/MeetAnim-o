"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { SectionTitle, Toggle, inputClassName } from "@/components/settings/settings-fields";
import type { AvailabilitySettings, ExceptionalClosure, TimeSlot } from "@/data/settings";
import { closureHoursLabel, closureScopeLabels } from "@/data/settings";
import { ClosureForm, newClosure } from "@/components/availability/availability-manager";
import { AppointmentDurationCard } from "@/components/settings/appointment-duration-card";
import { openingModesLabel, upcomingOpenings } from "@/lib/availability-editing";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import { closureLastDay, formatClosurePeriod, formatDateId, toDateId, type AvailabilityMode } from "@/lib/availability-status";
import { TimeInput } from "@/components/ui/date-time-input";

type AvailabilitySettingsTabProps = {
  value: AvailabilitySettings;
  practiceMode: PracticeMode;
  onChange: (value: AvailabilitySettings, message: string) => void;
  /** Prévient la page quand des modifications attendent d'être enregistrées. */
  onDirtyChange?: (dirty: boolean) => void;
};


export function AvailabilitySettingsTab({ value, practiceMode, onChange, onDirtyChange }: AvailabilitySettingsTabProps) {
  const practiced = { cabinet: hasCabinet(practiceMode), home: visitsHomes(practiceMode) };
  const [draft, setDraft] = useState(value);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  // La même fenêtre de fermeture que dans « Disponibilités » (décembre 2026) :
  // les jours d'abord, toute la journée par défaut.
  const [closureForm, setClosureForm] = useState<ExceptionalClosure | null>(null);
  const modes = (["cabinet", "home"] as AvailabilityMode[]).filter((mode) => practiced[mode === "cabinet" ? "cabinet" : "home"]);
  const todayId = toDateId(new Date());
  const closuresAhead = [...draft.closures].filter((item) => closureLastDay(item) >= todayId).sort((first, second) => first.date.localeCompare(second.date));
  const vacationsAhead = draft.vacations.filter((item) => item.endDate >= todayId);
  // Les ouvertures passées ne s'affichent plus.
  const openingsAhead = upcomingOpenings(draft.openings, toDateId(new Date()));

  function updateDay(dayId: string, updater: (day: AvailabilitySettings["days"][number]) => AvailabilitySettings["days"][number]) {
    setDraft((current) => ({ ...current, days: current.days.map((day) => day.id === dayId ? updater(day) : day) }));
  }

  function updateSlot(dayId: string, slotId: string, key: keyof TimeSlot, next: string | boolean) {
    updateDay(dayId, (day) => ({ ...day, slots: day.slots.map((slot) => slot.id === slotId ? { ...slot, [key]: next } : slot) }));
  }

  function addSlot(dayId: string) {
    updateDay(dayId, (day) => ({ ...day, enabled: true, slots: [...day.slots, { id: `slot-${Date.now()}`, start: "09:00", end: "12:00", ...practiced }] }));
  }

  function newClosureForPractice(): ExceptionalClosure {
    const closure = newClosure(modes[0] ?? "cabinet");
    return modes.length > 1 ? { ...closure, scope: "Tout fermer" } : closure;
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

  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-6">
        <SectionTitle title="Disponibilités habituelles" description="Cabinet et Domicile peuvent être ouverts indépendamment sur chaque plage." />
        <div className="space-y-3">
          {draft.days.map((day) => (
            <div key={day.id} className={`rounded-2xl border p-4 ${day.enabled ? "border-animeo-border bg-white" : "border-transparent bg-animeo-bg"}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-sm font-black ${day.enabled ? "bg-animeo-soft text-animeo-dark" : "bg-animeo-border-soft text-animeo-muted"}`}>{day.label.slice(0, 2)}</span>
                  <div><h3 className="font-black text-animeo-dark">{day.label}</h3><p className="text-xs text-animeo-muted">{day.enabled ? `${day.slots.length} plage${day.slots.length > 1 ? "s" : ""}` : "Fermé"}</p></div>
                </div>
                {/* Un seul interrupteur par journée. Cabinet et Domicile se
                    règlent plage par plage, juste dessous : deux raccourcis
                    de plus ici disaient la même chose autrement. */}
                <div className="flex flex-wrap items-center gap-2">
                  <Toggle checked={day.enabled} onChange={(enabled) => updateDay(day.id, (current) => ({ ...current, enabled, slots: enabled && current.slots.length === 0 ? [{ id: `slot-${day.id}`, start: "09:00", end: "18:00", ...practiced }] : current.slots }))} label={day.enabled ? "Activé" : "Fermé"} />
                </div>
              </div>

              {day.enabled ? (
                <div className="mt-4 space-y-2 border-t border-animeo-border-soft pt-4">
                  {day.slots.map((slot) => (
                    <div key={slot.id} className="grid gap-3 rounded-2xl bg-animeo-bg p-3 lg:grid-cols-[130px_20px_130px_minmax(260px,1fr)_44px] lg:items-center">
                      <TimeInput aria-label={`Début ${day.label}`} value={slot.start} onChange={(event) => updateSlot(day.id, slot.id, "start", event.target.value)} className={inputClassName} />
                      <span className="hidden text-center font-black text-animeo-muted lg:block">–</span>
                      <TimeInput aria-label={`Fin ${day.label}`} value={slot.end} onChange={(event) => updateSlot(day.id, slot.id, "end", event.target.value)} className={inputClassName} />
                      <div className="flex flex-wrap gap-2">
                        {practiced.cabinet ? <Toggle checked={slot.cabinet} onChange={(checked) => updateSlot(day.id, slot.id, "cabinet", checked)} label={`Cabinet : ${slot.cabinet ? "oui" : "non"}`} compact /> : null}
                        {practiced.home ? <Toggle checked={slot.home} onChange={(checked) => updateSlot(day.id, slot.id, "home", checked)} label={`Domicile : ${slot.home ? "oui" : "non"}`} compact /> : null}
                      </div>
                      {/* Pas de confirmation : rien n'est enregistré avant
                          « Enregistrer les disponibilités ». */}
                      <IconButton variant="danger" label="Supprimer la plage" onClick={() => updateDay(day.id, (current) => ({ ...current, slots: current.slots.filter((item) => item.id !== slot.id) }))} tooltipAlign="end">
                        <Trash2 aria-hidden="true" className="h-5 w-5" />
                      </IconButton>
                    </div>
                  ))}
                  <Button type="button" variant="secondary" onClick={() => addSlot(day.id)} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>Ajouter une plage horaire</Button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </Card>

      <AppointmentDurationCard draft={draft} homeVisits={practiced.home} onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))} />

      <Card className="p-5 sm:p-6">
        <SectionTitle
          title="Fermetures"
          description="Des jours où vos clients ne peuvent pas réserver en ligne : congés, formation, absence. Les rendez-vous déjà pris restent."
          action={<Button type="button" variant="secondary" onClick={() => setClosureForm(newClosureForPractice())} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>Programmer une fermeture</Button>}
        />

        <div className="space-y-2">
          {closuresAhead.map((item) => (
            <ClosureRow
              key={item.id}
              title={closureLastDay(item) === "2999-12-31" ? `Fermé à partir du ${formatDateId(item.date)}, jusqu’à nouvel ordre` : `Fermé ${formatClosurePeriod(item)}`}
              subtitle={`${item.reason || "Fermeture"} · ${modes.length > 1 ? `${closureScopeLabels[item.scope]}, ` : ""}${closureHoursLabel(item)}`}
              onEdit={() => setClosureForm(item)}
              onRemove={() => setDraft((current) => ({ ...current, closures: current.closures.filter((closureItem) => closureItem.id !== item.id) }))}
            />
          ))}
          {vacationsAhead.map((item) => <ClosureRow key={item.id} title={`Vacances · ${item.startDate} au ${item.endDate}`} subtitle="Cabinet et domicile fermés" onRemove={() => setDraft((current) => ({ ...current, vacations: current.vacations.filter((vacationItem) => vacationItem.id !== item.id) }))} />)}
          {closuresAhead.length === 0 && vacationsAhead.length === 0 ? <p className="rounded-2xl bg-animeo-bg p-4 text-sm text-animeo-muted">Aucune fermeture programmée.</p> : null}
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle title="Ouvertures exceptionnelles" description="Des créneaux ouverts un jour précis, en plus des horaires habituels. Elles l’emportent sur une fermeture ou des vacances le même jour." />
        <div className="space-y-2">
          {openingsAhead.map((item) => <ClosureRow key={item.id} title={`${item.date} · ${item.start} – ${item.end}`} subtitle={`${openingModesLabel(item)}${item.reason ? ` · ${item.reason}` : ""}`} onRemove={() => setDraft((current) => ({ ...current, openings: current.openings.filter((openingItem) => openingItem.id !== item.id) }))} />)}
          {openingsAhead.length === 0 ? <p className="rounded-2xl bg-animeo-bg p-4 text-sm text-animeo-muted">Aucune ouverture prévue. Dans l’agenda, sélectionnez un créneau fermé puis « Ouvrir exceptionnellement ».</p> : null}
        </div>
      </Card>

      {closureForm ? <ClosureForm value={closureForm} modes={modes} onSave={saveClosure} onClose={() => setClosureForm(null)} /> : null}

      {/* Toujours à portée (audit du 2026-12-07, A18) : le bouton était
          2 400 px sous les horaires. Collé au bas de l'écran, au-dessus de
          la barre du téléphone. */}
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex items-center justify-end gap-3 rounded-lg border border-animeo-border bg-animeo-surface/95 p-3 backdrop-blur md:bottom-4">
        {dirty ? <p role="status" className="mr-auto text-sm font-medium text-animeo-dark">Modifications non enregistrées</p> : null}
        <Button type="button" onClick={() => onChange(draft, "Disponibilités enregistrées")}>Enregistrer les disponibilités</Button>
      </div>
    </div>
  );
}

function ClosureRow({ title, subtitle, onEdit, onRemove }: { title: string; subtitle: string; onEdit?: () => void; onRemove: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-animeo-border p-4">
      <div className="min-w-0"><p className="font-extrabold text-animeo-dark">{title}</p><p className="text-xs text-animeo-muted">{subtitle}</p></div>
      <div className="flex shrink-0 gap-1">
        {onEdit ? <IconButton variant="quiet" label={`Modifier : ${title}`} tooltip="Modifier" onClick={onEdit}><Pencil aria-hidden="true" className="h-5 w-5" /></IconButton> : null}
        <IconButton variant="danger" label={`Supprimer : ${title}`} onClick={onRemove} tooltipAlign="end"><Trash2 aria-hidden="true" className="h-5 w-5" /></IconButton>
      </div>
    </div>
  );
}
