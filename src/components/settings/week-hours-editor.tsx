"use client";

import { useState } from "react";
import { Building2, Check, CopyPlus, House, Moon, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { TimeInput } from "@/components/ui/date-time-input";
import { Toggle, inputClassName } from "@/components/settings/settings-fields";
import type { DayAvailability, TimeSlot } from "@/data/settings";
import { copyDaySlots, daySummary } from "@/lib/availability-editing";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";

type OpenPanel = { dayId: string; mode: "edit" | "copy" };

/** La semaine d'un coup d'œil ; un seul jour s'ouvre à la fois, pour le modifier ou le recopier. */
export function WeekHoursEditor({ days, practiceMode, onChange }: { days: DayAvailability[]; practiceMode: PracticeMode; onChange: (update: (days: DayAvailability[]) => DayAvailability[]) => void }) {
  const [panel, setPanel] = useState<OpenPanel | null>(null);
  const practiced = { cabinet: hasCabinet(practiceMode), home: visitsHomes(practiceMode) };

  function updateDay(dayId: string, update: (day: DayAvailability) => DayAvailability) {
    onChange((current) => current.map((day) => (day.id === dayId ? update(day) : day)));
  }

  function toggleDay(day: DayAvailability, enabled: boolean) {
    updateDay(day.id, (current) => ({
      ...current,
      enabled,
      slots: enabled && current.slots.length === 0 ? [{ id: `slot-${day.id}-${Date.now()}`, start: "09:00", end: "18:00", ...practiced }] : current.slots,
    }));
    if (!enabled) setPanel((current) => (current?.dayId === day.id ? null : current));
  }

  return (
    <ul className="divide-y divide-animeo-border-soft rounded-lg border border-animeo-border">
      {days.map((day) => {
        const lines = daySummary(day, practiceMode);
        const open = panel?.dayId === day.id ? panel.mode : null;
        return (
          <li key={day.id} className="p-3 sm:px-4" data-testid={`day-${day.id}`}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 md:grid-cols-[8rem_minmax(0,1fr)_auto_auto]">
              <h3 className="text-sm font-semibold text-animeo-dark">{day.label}</h3>
              <div className="col-span-2 row-start-2 min-w-0 text-sm md:col-span-1 md:row-start-auto">
                {!day.enabled ? (
                  <p className="flex items-center gap-1.5 text-animeo-muted"><Moon aria-hidden="true" className="h-4 w-4" />Fermé</p>
                ) : lines.length === 0 ? (
                  <p className="text-animeo-warning">Aucune plage : ajoutez-en une ou fermez ce jour.</p>
                ) : (
                  <ul className="flex flex-wrap gap-x-4 gap-y-1">
                    {lines.map((line) => (
                      <li key={line.id} className="flex items-center gap-1.5 text-animeo-dark">
                        {line.place.includes("Cabinet") ? <Building2 aria-hidden="true" className="h-4 w-4 text-animeo" /> : null}
                        {/domicile/i.test(line.place) ? <House aria-hidden="true" className="h-4 w-4 text-animeo-home-text" /> : null}
                        <span className="tabular-nums">{line.hours}</span>
                        {line.place ? <span className="text-xs text-animeo-muted">{line.place}</span> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="col-span-2 row-start-3 flex flex-wrap gap-2 empty:hidden md:col-span-1 md:row-start-auto">
                {day.enabled ? (
                  <>
                    <Button type="button" variant="secondary" onClick={() => setPanel(open === "edit" ? null : { dayId: day.id, mode: "edit" })} aria-expanded={open === "edit"} icon={open === "edit" ? <Check aria-hidden="true" className="h-4 w-4" /> : <Pencil aria-hidden="true" className="h-4 w-4" />}>
                      <span>{open === "edit" ? "Terminer" : "Modifier"}<span className="sr-only"> : {day.label}</span></span>
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setPanel(open === "copy" ? null : { dayId: day.id, mode: "copy" })} aria-expanded={open === "copy"} icon={<CopyPlus aria-hidden="true" className="h-4 w-4" />}>
                      <span>Copier<span className="sr-only"> les horaires : {day.label}</span></span>
                    </Button>
                  </>
                ) : null}
              </div>
              <div className="col-start-2 row-start-1 justify-self-end md:col-start-4 md:row-start-auto">
                <Toggle checked={day.enabled} onChange={(enabled) => toggleDay(day, enabled)} label={day.enabled ? "Ouvert" : "Fermé"} ariaLabel={`${day.label} : ouvert`} compact />
              </div>
            </div>

            {open === "edit" ? (
              <div className="anim-fold mt-3 space-y-2">
                {day.slots.map((slot) => (
                  <SlotRow
                    key={slot.id}
                    day={day}
                    slot={slot}
                    practiced={practiced}
                    onChange={(patch) => updateDay(day.id, (current) => ({ ...current, slots: current.slots.map((item) => (item.id === slot.id ? { ...item, ...patch } : item)) }))}
                    onRemove={() => updateDay(day.id, (current) => ({ ...current, slots: current.slots.filter((item) => item.id !== slot.id) }))}
                  />
                ))}
                <Button type="button" variant="secondary" onClick={() => updateDay(day.id, (current) => ({ ...current, slots: [...current.slots, { id: `slot-${Date.now()}`, start: "09:00", end: "12:00", ...practiced }] }))} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>Ajouter une plage horaire</Button>
              </div>
            ) : null}
            {open === "copy" ? <CopyPanel days={days} source={day} onClose={() => setPanel(null)} onCopy={(targets) => { onChange((current) => copyDaySlots(current, day.id, targets)); setPanel(null); }} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

function SlotRow({ day, slot, practiced, onChange, onRemove }: { day: DayAvailability; slot: TimeSlot; practiced: { cabinet: boolean; home: boolean }; onChange: (patch: Partial<TimeSlot>) => void; onRemove: () => void }) {
  const wrongOrder = Boolean(slot.start && slot.end && slot.start >= slot.end);
  return (
    <div className="rounded-lg bg-animeo-bg p-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-[130px_130px_minmax(0,1fr)_44px] lg:items-center">
        <TimeInput aria-label={`Début ${day.label}`} value={slot.start} onChange={(event) => onChange({ start: event.target.value })} className={inputClassName} />
        <TimeInput aria-label={`Fin ${day.label}`} value={slot.end} onChange={(event) => onChange({ end: event.target.value })} className={inputClassName} />
        <div className="col-span-2 flex flex-wrap items-center gap-2 lg:col-span-1">
          {practiced.cabinet && practiced.home ? (
            <>
              <Toggle checked={slot.cabinet} onChange={(cabinet) => onChange({ cabinet })} label={`Cabinet : ${slot.cabinet ? "oui" : "non"}`} compact />
              <Toggle checked={slot.home} onChange={(home) => onChange({ home })} label={`Domicile : ${slot.home ? "oui" : "non"}`} compact />
            </>
          ) : null}
          {/* Pas de confirmation : rien n'est enregistré avant « Enregistrer les disponibilités ». */}
          <IconButton variant="danger" label="Supprimer la plage" onClick={onRemove} tooltipAlign="end" className="ml-auto lg:hidden"><Trash2 aria-hidden="true" className="h-5 w-5" /></IconButton>
        </div>
        <IconButton variant="danger" label="Supprimer la plage" onClick={onRemove} tooltipAlign="end" className="max-lg:hidden"><Trash2 aria-hidden="true" className="h-5 w-5" /></IconButton>
      </div>
      {wrongOrder ? <p role="alert" className="mt-2 text-sm font-semibold text-animeo-danger">L’heure de fin doit suivre l’heure de début.</p> : null}
      {practiced.cabinet && practiced.home && !slot.cabinet && !slot.home ? <p role="alert" className="mt-2 text-sm font-semibold text-animeo-danger">Choisissez le cabinet, le domicile ou les deux : sinon cette plage n’est proposée à personne.</p> : null}
    </div>
  );
}

function CopyPanel({ days, source, onCopy, onClose }: { days: DayAvailability[]; source: DayAvailability; onCopy: (targets: string[]) => void; onClose: () => void }) {
  const others = days.filter((day) => day.id !== source.id);
  const [targets, setTargets] = useState<string[]>([]);
  const toggle = (id: string) => setTargets((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  return (
    <fieldset className="anim-fold mt-3 rounded-lg bg-animeo-bg p-3">
      <legend className="sr-only">Copier les horaires de {source.label}</legend>
      <p className="text-sm font-semibold text-animeo-dark">Copier les horaires du {source.label.toLocaleLowerCase("fr-FR")} vers…</p>
      <p className="mt-0.5 text-xs text-animeo-muted">Les horaires des jours cochés seront remplacés.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {others.map((day) => {
          const checked = targets.includes(day.id);
          return (
            <label key={day.id} className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${checked ? "border-animeo bg-animeo-surface font-semibold text-animeo-dark" : "border-animeo-border bg-animeo-surface text-animeo-text"}`}>
              <input type="checkbox" checked={checked} onChange={() => toggle(day.id)} className="h-4 w-4 accent-[var(--theme-primary)]" />
              {day.label}
            </label>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" onClick={() => onCopy(targets)} disabled={targets.length === 0} icon={<CopyPlus aria-hidden="true" className="h-4 w-4" />}>Copier les horaires</Button>
        <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
      </div>
    </fieldset>
  );
}
