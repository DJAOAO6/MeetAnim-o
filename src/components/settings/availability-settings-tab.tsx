"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { Field, SectionTitle, Toggle, inputClassName } from "@/components/settings/settings-fields";
import type { AvailabilitySettings, ExceptionalClosure, TimeSlot, Vacation } from "@/data/settings";
import { closureScopeLabels } from "@/data/settings";
import { durationOptions } from "@/data/durations";
import { openingModesLabel, upcomingOpenings } from "@/lib/availability-editing";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import { toDateId } from "@/lib/availability-status";
import { DateInput, TimeInput } from "@/components/ui/date-time-input";

type AvailabilitySettingsTabProps = {
  value: AvailabilitySettings;
  practiceMode: PracticeMode;
  onChange: (value: AvailabilitySettings, message: string) => void;
  /** Prévient la page quand des modifications attendent d'être enregistrées. */
  onDirtyChange?: (dirty: boolean) => void;
};

const emptyClosure: Omit<ExceptionalClosure, "id"> = { date: "", start: "09:00", end: "18:00", scope: "Tout fermer", reason: "" };
const emptyVacation = { startDate: "", endDate: "" };

/** Pauses proposées ; une valeur déjà enregistrée hors liste reste affichée. */
function breakOptions(current: number): number[] {
  return [...new Set([0, 5, 10, 15, current])].sort((first, second) => first - second);
}

export function AvailabilitySettingsTab({ value, practiceMode, onChange, onDirtyChange }: AvailabilitySettingsTabProps) {
  const practiced = { cabinet: hasCabinet(practiceMode), home: visitsHomes(practiceMode) };
  const [draft, setDraft] = useState(value);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  const [showClosureForm, setShowClosureForm] = useState(false);
  const [showVacationForm, setShowVacationForm] = useState(false);
  const [closure, setClosure] = useState(emptyClosure);
  const [vacation, setVacation] = useState(emptyVacation);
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

  function addClosure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: ExceptionalClosure = { ...closure, id: `closure-${Date.now()}` };
    setDraft((current) => ({ ...current, closures: [...current.closures, next] }));
    setClosure(emptyClosure);
    setShowClosureForm(false);
  }

  function addVacation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Vacation = { ...vacation, id: `vacation-${Date.now()}` };
    setDraft((current) => ({ ...current, vacations: [...current.vacations, next] }));
    setVacation(emptyVacation);
    setShowVacationForm(false);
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

      <Card className="p-5 sm:p-6">
        <SectionTitle title="Temps de déplacement" description="Après un rendez-vous à domicile, ce temps reste bloqué dans l’agenda avant le rendez-vous suivant, au cabinet comme à domicile. La pause après un rendez-vous s’y ajoute." />
        <div className="max-w-sm"><Field label="Temps de trajet après un rendez-vous à domicile"><select value={draft.travelBuffer} onChange={(event) => setDraft((current) => ({ ...current, travelBuffer: Number(event.target.value) }))} className={inputClassName}>{[0, 15, 30, 45, 60].map((minutes) => <option key={minutes} value={minutes}>{minutes} minute{minutes > 1 ? "s" : ""}</option>)}</select></Field></div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle title="Durée des rendez-vous" description="Ces réglages pilotent la prise de rendez-vous en ligne et le formulaire de création de prestation — chaque rendez-vous ou prestation reste ensuite librement modifiable." />
        <div className="grid gap-4 sm:max-w-xl sm:grid-cols-2">
          <Field label="Durée par défaut d’une prestation">
            <select value={draft.defaultAppointmentDuration} onChange={(event) => setDraft((current) => ({ ...current, defaultAppointmentDuration: Number(event.target.value) }))} className={inputClassName}>
              {/* Même liste que les prestations ; une durée par défaut déjà
                  réglée hors liste (15 min) reste affichée et gardée. */}
              {durationOptions(draft.defaultAppointmentDuration).map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
            </select>
          </Field>
          <Field label="Proposer un rendez-vous toutes les…" hint="Détermine les heures de début proposées à vos clients : 9 h 00, 9 h 15, 9 h 30…">
            <select value={draft.slotInterval} onChange={(event) => setDraft((current) => ({ ...current, slotInterval: Number(event.target.value) }))} className={inputClassName}>
              <option value={0}>À la suite (durée de la prestation + pause)</option>
              {[10, 15, 20, 30].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
            </select>
          </Field>
          <Field label="Temps de pause après un rendez-vous" hint="Bloqué après chaque rendez-vous, au cabinet comme à domicile. À domicile, il s’ajoute au temps de trajet.">
            <select value={draft.breakAfterAppointment} onChange={(event) => setDraft((current) => ({ ...current, breakAfterAppointment: Number(event.target.value) }))} className={inputClassName}>
              {breakOptions(draft.breakAfterAppointment).map((minutes) => <option key={minutes} value={minutes}>{minutes === 0 ? "Aucune" : `${minutes} minutes`}</option>)}
            </select>
          </Field>
        </div>
        {/* Réservation en ligne à plusieurs horaires (chantier C8). */}
        <div className="mt-5 border-t border-animeo-border-soft pt-5">
          <Toggle
            checked={draft.allowMultipleSlotRequests ?? false}
            onChange={(checked) => setDraft((current) => ({ ...current, allowMultipleSlotRequests: checked }))}
            label="Le client peut proposer plusieurs horaires"
          />
          <p className="mt-2 max-w-2xl text-xs text-animeo-muted">
            Sur votre page de réservation, le client peut cocher « Je suis disponible à plusieurs horaires » et en proposer jusqu’à 3. Ils restent réservés jusqu’à ce que vous reteniez l’un d’eux ; sans réponse, la demande expire après 72 h (ou 24 h avant le premier horaire).
          </p>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle
          title="Fermetures exceptionnelles"
          description="Bloquez ponctuellement le Cabinet, le Domicile ou les deux."
          action={<div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setShowClosureForm(!showClosureForm)} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>Ajouter une fermeture</Button>
            <Button type="button" variant="secondary" onClick={() => setShowVacationForm(!showVacationForm)} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>Ajouter des vacances</Button>
          </div>}
        />

        {showClosureForm ? (
          <form onSubmit={addClosure} className="mb-4 grid gap-3 rounded-2xl bg-animeo-bg p-4 md:grid-cols-2 xl:grid-cols-5">
            <Field label="Date"><DateInput value={closure.date} onChange={(event) => setClosure((current) => ({ ...current, date: event.target.value }))} className={inputClassName} required /></Field>
            <Field label="Début"><TimeInput value={closure.start} onChange={(event) => setClosure((current) => ({ ...current, start: event.target.value }))} className={inputClassName} required /></Field>
            <Field label="Fin"><TimeInput value={closure.end} onChange={(event) => setClosure((current) => ({ ...current, end: event.target.value }))} className={inputClassName} required /></Field>
            <Field label="Portée"><select value={closure.scope} onChange={(event) => setClosure((current) => ({ ...current, scope: event.target.value as ExceptionalClosure["scope"] }))} className={inputClassName}><option value="Cabinet uniquement">Cabinet uniquement</option><option value="Domicile uniquement">Domicile uniquement</option><option value="Tout fermer">Cabinet et domicile</option></select></Field>
            <Field label="Motif facultatif"><input value={closure.reason} onChange={(event) => setClosure((current) => ({ ...current, reason: event.target.value }))} className={inputClassName} /></Field>
            <div className="flex gap-2 md:col-span-2 xl:col-span-5"><Button type="submit">Ajouter</Button><Button type="button" variant="secondary" onClick={() => setShowClosureForm(false)}>Annuler</Button></div>
          </form>
        ) : null}

        {showVacationForm ? (
          <form onSubmit={addVacation} className="mb-4 grid gap-3 rounded-2xl bg-animeo-bg p-4 md:grid-cols-2">
            <Field label="Date de début"><DateInput value={vacation.startDate} onChange={(event) => setVacation((current) => ({ ...current, startDate: event.target.value }))} className={inputClassName} required /></Field>
            <Field label="Date de fin"><DateInput min={vacation.startDate} value={vacation.endDate} onChange={(event) => setVacation((current) => ({ ...current, endDate: event.target.value }))} className={inputClassName} required /></Field>
            <div className="flex gap-2 md:col-span-2"><Button type="submit">Ajouter les vacances</Button><Button type="button" variant="secondary" onClick={() => setShowVacationForm(false)}>Annuler</Button></div>
          </form>
        ) : null}

        <div className="space-y-2">
          {draft.closures.map((item) => <ClosureRow key={item.id} title={`${item.date} · ${item.start} – ${item.end}`} subtitle={`${closureScopeLabels[item.scope]}${item.reason ? ` · ${item.reason}` : ""}`} onRemove={() => setDraft((current) => ({ ...current, closures: current.closures.filter((closureItem) => closureItem.id !== item.id) }))} />)}
          {draft.vacations.map((item) => <ClosureRow key={item.id} title={`Vacances · ${item.startDate} au ${item.endDate}`} subtitle="Cabinet et Domicile fermés" onRemove={() => setDraft((current) => ({ ...current, vacations: current.vacations.filter((vacationItem) => vacationItem.id !== item.id) }))} />)}
          {draft.closures.length === 0 && draft.vacations.length === 0 ? <p className="rounded-2xl bg-animeo-bg p-4 text-sm text-animeo-muted">Aucune fermeture programmée.</p> : null}
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <SectionTitle title="Ouvertures exceptionnelles" description="Des créneaux ouverts un jour précis, en plus des horaires habituels. Elles l’emportent sur une fermeture ou des vacances le même jour." />
        <div className="space-y-2">
          {openingsAhead.map((item) => <ClosureRow key={item.id} title={`${item.date} · ${item.start} – ${item.end}`} subtitle={`${openingModesLabel(item)}${item.reason ? ` · ${item.reason}` : ""}`} onRemove={() => setDraft((current) => ({ ...current, openings: current.openings.filter((openingItem) => openingItem.id !== item.id) }))} />)}
          {openingsAhead.length === 0 ? <p className="rounded-2xl bg-animeo-bg p-4 text-sm text-animeo-muted">Aucune ouverture prévue. Dans l’agenda, sélectionnez un créneau fermé puis « Ouvrir exceptionnellement ».</p> : null}
        </div>
      </Card>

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

function ClosureRow({ title, subtitle, onRemove }: { title: string; subtitle: string; onRemove: () => void }) {
  return <div className="flex items-center justify-between gap-4 rounded-2xl border border-animeo-border p-4"><div><p className="font-extrabold text-animeo-dark">{title}</p><p className="text-xs text-animeo-muted">{subtitle}</p></div><IconButton variant="danger" label={`Supprimer : ${title}`} onClick={onRemove} tooltipAlign="end"><Trash2 aria-hidden="true" className="h-5 w-5" /></IconButton></div>;
}
