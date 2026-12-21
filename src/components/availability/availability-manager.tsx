"use client";

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { TabPanel, Tabs } from "@/components/ui/tabs";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Modal, ModalSection, ModalTabsBar } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { notify } from "@/lib/notify";
import {
  getAppointmentsInPeriodAction,
  updateAvailabilityAction,
  updateManualAvailabilityAction,
  type AvailabilityConflict,
  type PeriodAppointment,
} from "@/lib/business-profile-actions";
import {
  availabilityStatus,
  closureAffects,
  closureLastDay,
  formatClosurePeriod,
  formatDateId,
  modeLabels,
  toDateId,
  type AvailabilityMode,
} from "@/lib/availability-status";
import type { AvailabilitySettings, ClosureScope, DayAvailability, ExceptionalClosure, ExceptionalOpening } from "@/data/settings";
import { closureHoursLabel, closureScopeLabels } from "@/data/settings";
import { addSlotForMode, copyModeSlots, isDayOpenFor, openDayForMode, openingModesLabel, removeSlotForMode, setDayModeClosed, upcomingOpenings, updateSlotForMode } from "@/lib/availability-editing";
import { hasCabinet, visitsHomes, type PracticeMode } from "@/lib/practice-mode";
import { CalendarX, Check, Copy, Pause, Pencil, Play, Plus, Trash2, X } from "lucide-react";
import { DateInput, TimeInput } from "@/components/ui/date-time-input";

const MESSAGE_MAX = 300;

const weekdayOrder = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const reasons = ["Congés", "Formation", "Absence", "Fermeture exceptionnelle", "Autre"];

/** Pastille de lieu : la même couleur que dans l'agenda et « Nouveau rendez-vous ». */
const modeDot: Record<AvailabilityMode, string> = { cabinet: "bg-place-cabinet", home: "bg-place-home" };

type Section = "hours" | "closures" | "message";

// Les onglets courts gardent la hauteur de la fenêtre : elle ne saute pas
// d'un onglet à l'autre.
const PANEL_MIN = "pt-5 sm:min-h-[min(34rem,60vh)]";

type AvailabilityManagerProps = {
  initialMode: AvailabilityMode;
  cabinetAvailable: boolean;
  practiceMode: PracticeMode;
  homeAvailable: boolean;
  availability: AvailabilitySettings;
  onClose: () => void;
  onApplied: (next: { cabinetAvailable: boolean; homeAvailable: boolean; availability: AvailabilitySettings }) => void;
};

function scopeFor(mode: AvailabilityMode): ClosureScope {
  return mode === "cabinet" ? "Cabinet uniquement" : "Domicile uniquement";
}

function newId(): string {
  return `closure-${Date.now()}-${Math.round(Math.random() * 1000)}`;
}

export function newClosure(mode: AvailabilityMode): ExceptionalClosure {
  const today = toDateId(new Date());
  return { id: newId(), date: today, endDate: today, start: "00:00", end: "23:59", scope: scopeFor(mode), reason: "Congés" };
}

/** Éléments ajoutés, retirés ou modifiés entre deux listes repérées par id. */
export function newOpening(mode: AvailabilityMode): ExceptionalOpening {
  return { id: newId(), date: toDateId(new Date()), start: "09:00", end: "12:00", cabinet: mode === "cabinet", home: mode === "home", reason: "" };
}

function listChanges<T extends { id: string }>(before: T[], after: T[]): number {
  const previous = new Map(before.map((item) => [item.id, JSON.stringify(item)]));
  const next = new Map(after.map((item) => [item.id, JSON.stringify(item)]));
  let count = 0;
  for (const [id, value] of next) if (previous.get(id) !== value) count += 1;
  for (const id of previous.keys()) if (!next.has(id)) count += 1;
  return count;
}

/** Ce que « Enregistrer » enverra, compté comme le praticien le voit : un jour, une fermeture, le message. */
function countChanges(saved: AvailabilitySettings, draft: AvailabilitySettings): number {
  const days = draft.days.filter((day) => JSON.stringify(day) !== JSON.stringify(saved.days.find((item) => item.label === day.label))).length;
  const message = (draft.publicMessage ?? "") !== (saved.publicMessage ?? "") ? 1 : 0;
  const total = days + listChanges(saved.closures, draft.closures) + listChanges(saved.openings ?? [], draft.openings ?? []) + message;
  return total || (JSON.stringify(saved) !== JSON.stringify(draft) ? 1 : 0);
}

/**
 * Disponibilités (règle des fenêtres, validée par Loïc le 2026-12-05) : le
 * lieu en tête, puis trois onglets — Horaires, Fermetures et ouvertures,
 * Message aux clients. Cabinet et domicile séparément.
 *
 * Deux natures d'information cohabitent volontairement, parce qu'elles ne
 * répondent pas à la même question :
 *
 * - la bascule manuelle (BusinessProfile.cabinetAvailable / homeAvailable)
 *   dit « en ce moment, j'accepte ou non des réservations ». Elle s'applique
 *   tout de suite, sans passer par « Enregistrer » ;
 * - les fermetures datées (AvailabilitySettings.closures) disent « à telles
 *   dates, je ne serai pas là ». Elles cessent de s'appliquer d'elles-mêmes
 *   passé leur date de fin : la réouverture automatique ne demande aucune
 *   tâche de fond.
 *
 * Dans les deux cas, seules les NOUVELLES réservations publiques sont
 * concernées : les rendez-vous déjà pris ne sont jamais annulés, et le
 * praticien continue d'en créer depuis son agenda.
 */
export function AvailabilityManager({ initialMode, cabinetAvailable, homeAvailable, practiceMode, availability, onClose, onApplied }: AvailabilityManagerProps) {
  // Un mode qu'on ne pratique pas n'apparaît pas : il n'y a rien à ouvrir
  // ni à fermer.
  const modes = (["cabinet", "home"] as AvailabilityMode[]).filter((item) => (item === "cabinet" ? hasCabinet(practiceMode) : visitsHomes(practiceMode)));
  // Ouvrir sur un mode non pratiqué afficherait un panneau sans sélecteur :
  // on retombe sur le premier mode réellement pratiqué.
  const [mode, setMode] = useState<AvailabilityMode>(modes.includes(initialMode) ? initialMode : (modes[0] ?? initialMode));
  const [section, setSection] = useState<Section>("hours");
  const [cabinet, setCabinet] = useState(cabinetAvailable);
  const [home, setHome] = useState(homeAvailable);
  const [draft, setDraft] = useState<AvailabilitySettings>(availability);
  const [saving, setSaving] = useState(false);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [conflicts, setConflicts] = useState<AvailabilityConflict[] | null>(null);
  const [closureForm, setClosureForm] = useState<ExceptionalClosure | null>(null);
  const [openingForm, setOpeningForm] = useState<ExceptionalOpening | null>(null);

  const manuallyOpen = mode === "cabinet" ? cabinet : home;
  const status = useMemo(() => availabilityStatus(mode, manuallyOpen, draft), [mode, manuallyOpen, draft]);
  const modeClosures = useMemo(
    () => draft.closures.filter((closure) => closureAffects(closure, mode)).sort((a, b) => a.date.localeCompare(b.date)),
    [draft.closures, mode],
  );
  const modeOpenings = useMemo(() => upcomingOpenings(draft.openings, toDateId(new Date())).filter((opening) => opening[mode]), [draft.openings, mode]);

  const changes = countChanges(availability, draft);
  const dirty = changes > 0;
  const place = mode === "cabinet" ? "au cabinet" : "à domicile";

  async function applyManual(nextCabinet: boolean, nextHome: boolean, message: string) {
    setSaving(true);
    const result = await updateManualAvailabilityAction(nextCabinet, nextHome);
    setSaving(false);
    if (!result.ok) { notify.error(result.error); return; }
    setCabinet(nextCabinet);
    setHome(nextHome);
    onApplied({ cabinetAvailable: nextCabinet, homeAvailable: nextHome, availability: draft });
    notify.success(message);
  }

  function openNow() {
    void applyManual(mode === "cabinet" ? true : cabinet, mode === "home" ? true : home, `${modeLabels[mode]} ouvert aux réservations.`);
  }

  function closeNow() {
    setConfirmingClose(false);
    void applyManual(
      mode === "cabinet" ? false : cabinet,
      mode === "home" ? false : home,
      `${modeLabels[mode]} fermé aux nouvelles réservations.`,
    );
  }

  function updateDay(label: string, update: (day: DayAvailability) => DayAvailability) {
    setDraft((current) => ({
      ...current,
      days: current.days.map((day) => (day.label === label ? update(day) : day)),
    }));
  }

  /** « Copier le lundi sur tous les jours ouverts » : les jours fermés le restent. */
  function copyToOpenDays(source: DayAvailability) {
    setDraft((current) => ({
      ...current,
      days: current.days.map((day) => (day.label !== source.label && isDayOpenFor(day, mode) ? copyModeSlots(day, source, mode) : day)),
    }));
  }

  async function save(force = false) {
    setSaving(true);
    const result = await updateAvailabilityAction(draft, force);
    setSaving(false);
    if (!result.ok) {
      // Des rendez-vous déjà pris sortiraient des plages ouvertes. Ce n'est
      // pas une panne, et ce n'est pas non plus à l'application de trancher :
      // on montre lesquels, et le praticien décide. Sans cette issue, des
      // horaires devenus faux ne pouvaient plus être corrigés du tout.
      if (result.conflicts?.length) {
        setConflicts(result.conflicts);
        return;
      }
      notify.error(result.error);
      return;
    }
    setConflicts(null);
    onApplied({ cabinetAvailable: cabinet, homeAvailable: home, availability: draft });
    notify.success("Disponibilités enregistrées.");
    onClose();
  }

  /** Les rendez-vous concernés, du plus proche au plus lointain. */
  function conflictSummary(items: AvailabilityConflict[]): string {
    const shown = items.slice(0, 5).map((item) => `${formatDateId(item.date)} à ${item.start} — ${item.animalName} (${item.clientName})`);
    const rest = items.length - shown.length;
    return [
      `${items.length} rendez-vous déjà prévu${items.length > 1 ? "s" : ""} ne tiendra${items.length > 1 ? "ont" : ""} plus dans vos horaires :`,
      ...shown,
      rest > 0 ? `…et ${rest} autre${rest > 1 ? "s" : ""}.` : null,
      "Ils ne sont ni annulés ni déplacés : ils resteront à leur place dans votre agenda, en dehors des plages ouvertes à la réservation.",
    ].filter(Boolean).join("\n");
  }

  const statusTone = !manuallyOpen ? "bg-animeo-error" : status.kind === "closing" ? "bg-animeo-warning" : "bg-animeo-positive";
  const statusTitle = !manuallyOpen
    ? `${modeLabels[mode]} fermé aux réservations`
    : status.kind === "closing"
      ? `${modeLabels[mode]} fermé ${formatClosurePeriod(status.closure)}`
      : `${modeLabels[mode]} ouvert aux réservations`;
  const statusDetail = !manuallyOpen
    ? `Vos clients ne peuvent plus réserver ${place}. Vos rendez-vous déjà prévus restent en place.`
    : status.kind === "closing"
      ? "Les réservations reprennent d’elles-mêmes ensuite."
      : status.kind === "scheduled"
        ? `Fermeture prévue ${formatClosurePeriod(status.closure)}.`
        : "Vos clients réservent en ligne aux horaires ci-dessous.";

  return (
    <>
      <Modal
        title="Disponibilités"
        description="Horaires, fermetures et message de votre page de réservation."
        onClose={onClose}
        size="md"
        headerAction={modes.length > 1 ? <ModeSwitch modes={modes} value={mode} onChange={setMode} /> : null}
        summary={dirty ? <p className="text-sm text-animeo-muted">{changes} modification{changes > 1 ? "s" : ""} non enregistrée{changes > 1 ? "s" : ""}</p> : null}
        footer={
          <>
            <Button variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
            <Button onClick={() => void save()} disabled={saving || !dirty} icon={<Check aria-hidden="true" className="h-4 w-4" />}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
          </>
        }
      >
        {/* Les onglets restent en haut quand la semaine défile. */}
        <ModalTabsBar>
          <Tabs
            label="Rubriques des disponibilités"
            idPrefix="disponibilites"
            variant="underline"
            tabs={[
              { id: "hours", label: "Horaires" },
              { id: "closures", label: "Fermetures et ouvertures", shortLabel: "Fermetures", count: modeClosures.length + modeOpenings.length },
              { id: "message", label: "Message aux clients", shortLabel: "Message" },
            ]}
            value={section}
            onChange={setSection}
          />
        </ModalTabsBar>

        {section === "hours" ? (
          <TabPanel idPrefix="disponibilites" tab="hours">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-animeo-border-soft py-4">
              <div className="min-w-0 flex-1 basis-64">
                <p className="flex items-center gap-2.5 font-semibold text-animeo-dark">
                  <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${statusTone}`} />
                  {statusTitle}
                </p>
                <p className="pl-5 text-sm text-animeo-muted">{statusDetail}</p>
              </div>
              <div className="max-sm:w-full max-sm:pl-5">
                {manuallyOpen ? (
                  // Deux gestes, tous deux visibles (décembre 2026 : « fermer
                  // les réservations en ligne, dur à comprendre ») : des jours
                  // précis, ou tout arrêter jusqu'à ce que l'on rouvre.
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" disabled={saving} onClick={() => setClosureForm(newClosure(mode))} icon={<CalendarX aria-hidden="true" className="h-4 w-4" />}>Programmer une fermeture</Button>
                    <Button variant="secondary" disabled={saving} onClick={() => setConfirmingClose(true)} icon={<Pause aria-hidden="true" className="h-4 w-4" />}>Fermer jusqu’à nouvel ordre</Button>
                  </div>
                ) : (
                  <Button variant="secondary" disabled={saving} onClick={openNow} icon={<Play aria-hidden="true" className="h-4 w-4 text-animeo-positive" />}>
                    Ouvrir maintenant
                  </Button>
                )}
              </div>
            </div>

            <WeeklyHours mode={mode} days={draft.days} onChange={updateDay} onCopy={copyToOpenDays} />
          </TabPanel>
        ) : null}

        {section === "closures" ? (
          <TabPanel idPrefix="disponibilites" tab="closures" className={PANEL_MIN}>
            <dl className="mb-4 grid gap-2 rounded-xl bg-animeo-bg p-3 text-sm sm:grid-cols-2" data-testid="closures-help">
              <div>
                <dt className="font-semibold text-animeo-dark">Fermeture</dt>
                <dd className="text-animeo-muted">Bloque la réservation en ligne : un jour, plusieurs jours ou quelques heures.</dd>
              </div>
              <div>
                <dt className="font-semibold text-animeo-dark">Ouverture exceptionnelle</dt>
                <dd className="text-animeo-muted">Ouvre un créneau un jour précis, en dehors de vos horaires habituels.</dd>
              </div>
            </dl>
            <ModalSection
              title="Fermetures prévues"
              action={
                <Button variant="secondary" size="sm" onClick={() => setClosureForm(newClosure(mode))} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>
                  Programmer une fermeture
                </Button>
              }
            >
              {modeClosures.length > 0 ? (
                <ul className="divide-y divide-animeo-border-soft">
                  {modeClosures.map((closure) => (
                    <li key={closure.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-animeo-dark">
                          {formatDateId(closure.date)}
                          {closureLastDay(closure) !== closure.date ? <> <span aria-hidden="true">→</span> {closureLastDay(closure) === "2999-12-31" ? "sans date de fin" : formatDateId(closureLastDay(closure))}</> : null}
                        </p>
                        <p className="truncate text-sm text-animeo-muted">{closure.reason || "Fermeture"} · {closureScopeLabels[closure.scope]}, {closureHoursLabel(closure)}</p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <IconButton variant="quiet" label={`Modifier la fermeture du ${formatDateId(closure.date)}`} tooltip="Modifier" onClick={() => setClosureForm(closure)}>
                          <Pencil aria-hidden="true" className="h-4 w-4" />
                        </IconButton>
                        <IconButton variant="danger" label={`Supprimer la fermeture du ${formatDateId(closure.date)}`} tooltip="Supprimer" onClick={() => setDraft((current) => ({ ...current, closures: current.closures.filter((item) => item.id !== closure.id) }))} tooltipAlign="end">
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </IconButton>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-animeo-muted">Aucune fermeture prévue {place}.</p>
              )}
            </ModalSection>

            <ModalSection
              title="Ouvertures exceptionnelles"
              action={
                <Button variant="secondary" size="sm" onClick={() => setOpeningForm(newOpening(mode))} icon={<Plus aria-hidden="true" className="h-4 w-4" />}>
                  Ajouter une ouverture
                </Button>
              }
            >
              {modeOpenings.length > 0 ? null : (
                <p className="text-sm text-animeo-muted">Aucune ouverture prévue {place}. Vous pouvez aussi en créer depuis l’agenda : sélectionnez un créneau fermé puis « Ouvrir exceptionnellement ».</p>
              )}
              <ul className="divide-y divide-animeo-border-soft" aria-label="Ouvertures exceptionnelles">
                {modeOpenings.map((opening) => (
                  <li key={opening.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-animeo-dark">{formatDateId(opening.date)} · {opening.start} – {opening.end}</p>
                      <p className="truncate text-sm text-animeo-muted">{opening.reason || "Ouverture exceptionnelle"} · {openingModesLabel(opening)}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <IconButton variant="quiet" label={`Modifier l’ouverture du ${formatDateId(opening.date)}`} tooltip="Modifier" onClick={() => setOpeningForm(opening)}>
                        <Pencil aria-hidden="true" className="h-4 w-4" />
                      </IconButton>
                      <IconButton variant="danger" label={`Supprimer l’ouverture du ${formatDateId(opening.date)}`} tooltip="Supprimer" onClick={() => setDraft((current) => ({ ...current, openings: current.openings.filter((item) => item.id !== opening.id) }))} tooltipAlign="end">
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </IconButton>
                    </div>
                  </li>
                ))}
              </ul>
            </ModalSection>
          </TabPanel>
        ) : null}

        {section === "message" ? (
          <TabPanel idPrefix="disponibilites" tab="message" className={PANEL_MIN}>
            <label htmlFor="disponibilites-message" className="block font-semibold text-animeo-dark">Message affiché aux clients</label>
            <p id="disponibilites-message-aide" className="mb-2 text-sm text-animeo-muted">En haut de votre page de réservation, cabinet et domicile. Laissez vide pour ne rien afficher.</p>
            <textarea
              id="disponibilites-message"
              aria-describedby="disponibilites-message-aide"
              value={draft.publicMessage ?? ""}
              maxLength={MESSAGE_MAX}
              onChange={(event) => setDraft((current) => ({ ...current, publicMessage: event.target.value }))}
              rows={4}
              placeholder="Ex. Le cabinet est exceptionnellement fermé cette semaine. Merci pour votre compréhension !"
              className="w-full resize-y rounded-md border border-animeo-border-strong bg-animeo-surface p-3 text-sm text-animeo-dark outline-none focus:border-animeo"
            />
            <p className="mt-1 text-right text-xs tabular-nums text-animeo-muted">{(draft.publicMessage ?? "").length} / {MESSAGE_MAX}</p>
          </TabPanel>
        ) : null}
      </Modal>

      {conflicts ? (
        <ConfirmModal
          title="Enregistrer malgré des rendez-vous hors horaires ?"
          message={conflictSummary(conflicts)}
          confirmLabel="Enregistrer quand même"
          destructive={false}
          onConfirm={() => { setConflicts(null); void save(true); }}
          onClose={() => setConflicts(null)}
        />
      ) : null}

      {confirmingClose ? (
        <ConfirmModal
          title={`Fermer le ${modeLabels[mode].toLowerCase()} aux réservations jusqu’à nouvel ordre ?`}
          message={`Les visiteurs de votre page de réservation ne pourront plus prendre de rendez-vous ${place} tant que vous ne le rouvrez pas. Vos rendez-vous déjà prévus ne sont pas annulés, et vous pouvez toujours en créer depuis votre agenda.`}
          confirmLabel="Fermer"
          onConfirm={closeNow}
          onClose={() => setConfirmingClose(false)}
        />
      ) : null}

      {closureForm ? (
        <ClosureForm
          value={closureForm}
          modes={modes}
          onClose={() => setClosureForm(null)}
          onSave={(closure) => {
            setDraft((current) => ({
              ...current,
              closures: current.closures.some((item) => item.id === closure.id)
                ? current.closures.map((item) => (item.id === closure.id ? closure : item))
                : [...current.closures, closure],
            }));
            setClosureForm(null);
          }}
        />
      ) : null}

      {openingForm ? (
        <OpeningForm
          value={openingForm}
          practiceMode={practiceMode}
          onClose={() => setOpeningForm(null)}
          onSave={(opening) => {
            setDraft((current) => ({
              ...current,
              openings: current.openings.some((item) => item.id === opening.id)
                ? current.openings.map((item) => (item.id === opening.id ? opening : item))
                : [...current.openings, opening],
            }));
            setOpeningForm(null);
          }}
        />
      ) : null}
    </>
  );
}

/** Cabinet / Domicile : un choix qui change tout le contenu, donc des boutons radio et non des onglets. */
function ModeSwitch({ modes, value, onChange }: { modes: AvailabilityMode[]; value: AvailabilityMode; onChange: (mode: AvailabilityMode) => void }) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
    const next = modes[(modes.indexOf(value) + step + modes.length) % modes.length];
    onChange(next);
    event.currentTarget.querySelector<HTMLElement>(`[data-mode="${next}"]`)?.focus();
  }

  return (
    <div role="radiogroup" aria-label="Lieu" onKeyDown={handleKeyDown} className="grid grid-cols-2 rounded-lg bg-animeo-bg p-[3px] sm:inline-grid">
      {modes.map((item) => {
        const active = item === value;
        return (
          <button
            key={item}
            type="button"
            role="radio"
            data-mode={item}
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item)}
            className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition sm:min-h-9 ${
              active ? "bg-animeo-surface text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"
            }`}
          >
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${modeDot[item]}`} />
            {modeLabels[item]}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Horaires habituels du mode affiché, et de lui seul : les plages de l'autre
 * mode n'apparaissent pas, et rien de ce qui se fait ici ne les change (voir
 * availability-editing.ts). Chaque jour se règle sur place : interrupteur,
 * heures, « + Plage ».
 */
function WeeklyHours({ mode, days, onChange, onCopy }: { mode: AvailabilityMode; days: AvailabilitySettings["days"]; onChange: (label: string, update: (day: DayAvailability) => DayAvailability) => void; onCopy: (source: DayAvailability) => void }) {
  const ordered = weekdayOrder
    .map((label) => days.find((day) => day.label === label))
    .filter((day): day is AvailabilitySettings["days"][number] => Boolean(day));
  const openDays = ordered.filter((day) => isDayOpenFor(day, mode));
  const source = openDays[0];

  return (
    <>
      <ul aria-label="Horaires de la semaine">
        {ordered.map((day) => {
          const open = isDayOpenFor(day, mode);
          const modeSlots = open ? day.slots.filter((slot) => slot[mode]) : [];
          const dayName = day.label.toLowerCase();
          return (
            <li key={day.label} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-animeo-border-soft py-3 last:border-b-0 sm:grid-cols-[auto_6rem_minmax(0,1fr)_auto] sm:gap-x-4">
              <Switch
                checked={open}
                label={`Ouvert le ${dayName}`}
                onChange={() => onChange(day.label, (current) => (open ? setDayModeClosed(current, mode) : openDayForMode(current, mode)))}
              />
              <span className={`font-medium ${open ? "text-animeo-dark" : "text-animeo-muted"}`}>{day.label}</span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:order-last max-sm:col-span-3 max-sm:pl-[3.25rem]">
                {open ? (
                  // Clé = position : modifier une plage partagée la remplace
                  // par une plage propre à ce mode, et le champ en cours de
                  // saisie doit garder le focus.
                  modeSlots.map((slot, index) => (
                    <span key={index} className="flex items-center gap-1.5">
                      <TimeInput
                        value={slot.start}
                        aria-label={`Début de la plage ${index + 1} du ${dayName}`}
                        onChange={(event) => onChange(day.label, (current) => updateSlotForMode(current, slot.id, mode, { start: event.target.value }))}
                        className="h-10 w-[6.25rem] rounded-md border border-animeo-border-strong bg-animeo-surface px-2 text-sm tabular-nums text-animeo-dark"
                      />
                      <span aria-hidden="true" className="text-animeo-muted">–</span>
                      <TimeInput
                        value={slot.end}
                        aria-label={`Fin de la plage ${index + 1} du ${dayName}`}
                        onChange={(event) => onChange(day.label, (current) => updateSlotForMode(current, slot.id, mode, { end: event.target.value }))}
                        className="h-10 w-[6.25rem] rounded-md border border-animeo-border-strong bg-animeo-surface px-2 text-sm tabular-nums text-animeo-dark"
                      />
                      {modeSlots.length > 1 ? (
                        <IconButton variant="quiet" label={`Retirer la plage ${index + 1} du ${dayName}`} tooltip="Retirer" onClick={() => onChange(day.label, (current) => removeSlotForMode(current, slot.id, mode))}>
                          <X aria-hidden="true" className="h-4 w-4" />
                        </IconButton>
                      ) : null}
                    </span>
                  ))
                ) : (
                  <span className="text-sm text-animeo-muted max-sm:hidden">Fermé</span>
                )}
              </div>
              {open ? (
                <button
                  type="button"
                  aria-label={`Ajouter une plage le ${dayName}`}
                  onClick={() => onChange(day.label, (current) => addSlotForMode(current, mode, ...nextSlotTimes(modeSlots.at(-1)?.end)))}
                  className="inline-flex min-h-10 items-center gap-1 justify-self-end rounded-md px-2 text-sm font-medium text-animeo hover:bg-animeo-soft"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Plage
                </button>
              ) : (
                // Sur téléphone, « Fermé » reste sur la ligne du jour.
                <span aria-hidden="true" className="justify-self-end text-sm text-animeo-muted sm:hidden">Fermé</span>
              )}
            </li>
          );
        })}
      </ul>

      {source && openDays.length > 1 ? (
        <Button variant="secondary" className="mt-3" onClick={() => onCopy(source)} icon={<Copy aria-hidden="true" className="h-4 w-4" />}>
          Copier le {source.label.toLowerCase()} sur tous les jours ouverts
        </Button>
      ) : null}
    </>
  );
}

/** Une nouvelle plage commence après la dernière : 14:00 – 18:00 derrière une matinée, plutôt qu'un doublon de 09:00. */
function nextSlotTimes(lastEnd?: string): [string, string] {
  if (!lastEnd) return ["09:00", "12:00"];
  const [hours, minutes] = lastEnd.split(":").map(Number);
  const start = Math.min(hours * 60 + minutes + 60, 22 * 60);
  const end = Math.min(start + 4 * 60, 23 * 60 + 59);
  const format = (total: number) => `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  return [format(start), format(end)];
}

const longDay = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
function dayText(dateId: string): string {
  return longDay.format(new Date(`${dateId}T12:00:00`));
}

/**
 * Programmation d'une fermeture, la même partout (fenêtre Disponibilités et
 * Paramètres). Décembre 2026 : « il n'y a jamais une option pour toute la
 * journée… le parcours est trop compliqué ». D'abord les jours, du… au…,
 * toute la journée par défaut ; les heures seulement à la demande ; une
 * phrase dit ce qui va se passer. Les rendez-vous déjà prévus sont comptés
 * et annoncés : fermer n'annule rien, mais il y a des personnes à prévenir.
 */
export function ClosureForm({ value, modes = ["cabinet", "home"], onSave, onClose }: { value: ExceptionalClosure; modes?: AvailabilityMode[]; onSave: (closure: ExceptionalClosure) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value);
  // Fermeture sans fin : seulement celle déjà enregistrée ainsi (« Fermer
  // jusqu'à nouvel ordre » la crée). Une nouvelle a toujours un dernier jour.
  const [openEnded, setOpenEnded] = useState(value.endDate === "2999-12-31");
  const [allDay, setAllDay] = useState(value.start === "00:00" && value.end === "23:59");
  const [appointments, setAppointments] = useState<PeriodAppointment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const scope: "cabinet" | "home" | "both" = draft.scope === "Tout fermer" ? "both" : draft.scope === "Cabinet uniquement" ? "cabinet" : "home";
  const endDate = !draft.endDate || draft.endDate === "2999-12-31" ? draft.date : draft.endDate;
  const lastDay = openEnded ? draft.date : endDate;

  useEffect(() => {
    let cancelled = false;
    void getAppointmentsInPeriodAction(draft.date, lastDay, scope).then((rows) => { if (!cancelled) setAppointments(rows); });
    return () => { cancelled = true; };
  }, [draft.date, lastDay, scope]);

  function submit() {
    if (!draft.date) return setError("Choisissez le premier jour fermé.");
    if (!openEnded && endDate < draft.date) return setError("Le dernier jour doit venir après le premier.");
    const hours = allDay ? { start: "00:00", end: "23:59" } : { start: draft.start, end: draft.end };
    if (!allDay && (!hours.start || !hours.end || hours.start >= hours.end)) return setError("L’heure de fin doit suivre l’heure de début.");
    const usedScope = modes.length === 1 ? scopeFor(modes[0]) : draft.scope;
    onSave({ ...draft, ...hours, scope: usedScope, endDate: openEnded ? "2999-12-31" : endDate });
  }

  const place = modes.length === 1 ? "" : draft.scope === "Tout fermer" ? "cabinet et domicile" : draft.scope === "Cabinet uniquement" ? "cabinet seulement" : "domicile seulement";
  const days = openEnded
    ? `à partir du ${dayText(draft.date)}, jusqu’à ce que vous rouvriez`
    : endDate === draft.date ? `le ${dayText(draft.date)}` : `du ${dayText(draft.date)} au ${dayText(endDate)}`;
  const hoursText = allDay ? "toute la journée" : `de ${draft.start} à ${draft.end}`;
  const inputClass = "min-h-11 w-full rounded-md border border-animeo-border-strong bg-animeo-surface px-3 text-sm text-animeo-dark";
  const scopeChoices: { value: ClosureScope; label: string }[] = [
    { value: "Tout fermer", label: "Les deux" },
    { value: "Cabinet uniquement", label: "Cabinet" },
    { value: "Domicile uniquement", label: "Domicile" },
  ];

  return (
    <Modal
      title="Programmer une fermeture"
      description="Vos clients ne pourront pas réserver en ligne ces jours-là. Les rendez-vous déjà pris ne sont pas annulés."
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
          <Button onClick={submit}>Programmer</Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <p role="alert" className="rounded-xl bg-animeo-danger-soft px-4 py-3 text-sm font-bold text-animeo-danger">{error}</p> : null}

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-animeo-muted">Du</span>
            <DateInput
              value={draft.date}
              onChange={(event) => {
                const date = event.target.value;
                // Un seul jour par défaut : le dernier jour suit le premier.
                setDraft((current) => ({ ...current, date, endDate: !current.endDate || current.endDate === "2999-12-31" || current.endDate <= current.date || current.endDate < date ? date : current.endDate }));
              }}
              className={inputClass}
            />
          </label>
          {openEnded ? null : (
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-animeo-muted">Au (dernier jour fermé)</span>
              <DateInput min={draft.date} value={endDate} onChange={(event) => setDraft((current) => ({ ...current, endDate: event.target.value }))} className={inputClass} />
            </label>
          )}
        </div>
        {value.endDate === "2999-12-31" ? (
          <label className="flex items-center gap-2.5">
            <input type="checkbox" checked={openEnded} onChange={(event) => setOpenEnded(event.target.checked)} className="h-5 w-5 accent-animeo" />
            <span className="text-sm font-bold text-animeo-dark">Sans date de reprise</span>
          </label>
        ) : null}

        <fieldset className="space-y-3">
          <legend className="sr-only">Heures fermées</legend>
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(event) => {
                const checked = event.target.checked;
                setAllDay(checked);
                if (!checked && draft.start === "00:00" && draft.end === "23:59") setDraft((current) => ({ ...current, start: "12:00", end: "14:00" }));
              }}
              className="h-5 w-5 accent-animeo"
            />
            <span className="text-sm font-bold text-animeo-dark">Toute la journée</span>
          </label>
          {allDay ? null : (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-animeo-muted">Fermé de</span>
                <TimeInput value={draft.start} onChange={(event) => setDraft((current) => ({ ...current, start: event.target.value }))} className={inputClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-animeo-muted">À</span>
                <TimeInput value={draft.end} onChange={(event) => setDraft((current) => ({ ...current, end: event.target.value }))} className={inputClass} />
              </label>
            </div>
          )}
        </fieldset>

        {modes.length > 1 ? (
          <fieldset>
            <legend className="mb-1.5 block text-xs font-medium text-animeo-muted">Ce qui ferme</legend>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-animeo-bg p-1">
              {scopeChoices.map((choice) => (
                <button
                  key={choice.value}
                  type="button"
                  aria-pressed={draft.scope === choice.value}
                  onClick={() => setDraft((current) => ({ ...current, scope: choice.value }))}
                  className={`min-h-10 rounded-md text-sm font-semibold transition ${draft.scope === choice.value ? "bg-animeo-surface text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`}
                >
                  {choice.label}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-animeo-muted">Motif</span>
          <select value={reasons.includes(draft.reason) ? draft.reason : "Autre"} onChange={(event) => setDraft((current) => ({ ...current, reason: event.target.value }))} className={inputClass}>
            {reasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
          </select>
          <span className="mt-1 block text-xs text-animeo-muted">Pour vous : ce motif n’est pas affiché à vos clients.</span>
        </label>

        <p className="rounded-xl bg-animeo-bg p-3 text-sm text-animeo-dark" data-testid="closure-summary">
          Fermé {days}, {hoursText}{place ? ` (${place})` : ""}.
        </p>

        {appointments.length > 0 ? (
          <div className="rounded-xl bg-animeo-info-soft p-4">
            <p className="text-sm font-extrabold text-animeo-dark">
              {appointments.length} rendez-vous déjà prévu{appointments.length > 1 ? "s" : ""} sur cette période
            </p>
            <p className="mt-1 text-xs text-animeo-dark">Ces rendez-vous ne seront pas annulés automatiquement.</p>
            <ul className="mt-2 space-y-1 text-xs text-animeo-dark">
              {appointments.slice(0, 4).map((appointment) => (
                <li key={appointment.id}>{formatDateId(appointment.date)} · {appointment.start} — {appointment.animalName} ({appointment.clientName})</li>
              ))}
              {appointments.length > 4 ? <li>… et {appointments.length - 4} autre{appointments.length - 4 > 1 ? "s" : ""}.</li> : null}
            </ul>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export function OpeningForm({ value, practiceMode, onSave, onClose }: { value: ExceptionalOpening; practiceMode: PracticeMode; onSave: (opening: ExceptionalOpening) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const practiced = { cabinet: hasCabinet(practiceMode), home: visitsHomes(practiceMode) };
  const inputClass = "min-h-11 w-full rounded-md border border-animeo-border-strong bg-animeo-surface px-3 text-sm text-animeo-dark";

  function submit() {
    const opening = { ...draft, cabinet: draft.cabinet && practiced.cabinet, home: draft.home && practiced.home, reason: draft.reason.trim() };
    if (!opening.date) return setError("Choisissez le jour de l’ouverture.");
    if (!opening.start || !opening.end || opening.start >= opening.end) return setError("L’heure de fin doit suivre l’heure de début.");
    if (!opening.cabinet && !opening.home) return setError("Choisissez le cabinet, le domicile ou les deux.");
    onSave(opening);
  }

  return (
    <Modal
      title="Ajouter une ouverture"
      description="Ce créneau sera proposé à la réservation ce jour-là seulement, même en dehors de vos horaires habituels ou pendant une fermeture."
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
          <Button onClick={submit}>Ajouter</Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <p role="alert" className="rounded-xl bg-animeo-danger-soft px-4 py-3 text-sm font-bold text-animeo-danger">{error}</p> : null}
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-animeo-muted">Le</span>
          <DateInput value={draft.date} onChange={(event) => setDraft((current) => ({ ...current, date: event.target.value }))} className={inputClass} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-animeo-muted">Ouvert de</span>
            <TimeInput value={draft.start} onChange={(event) => setDraft((current) => ({ ...current, start: event.target.value }))} className={inputClass} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-animeo-muted">À</span>
            <TimeInput value={draft.end} onChange={(event) => setDraft((current) => ({ ...current, end: event.target.value }))} className={inputClass} />
          </label>
        </div>
        {practiced.cabinet && practiced.home ? (
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-animeo-muted">Ouvert pour</legend>
            <div className="flex flex-wrap gap-2">
              {(["cabinet", "home"] as const).map((item) => (
                <label key={item} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-bold ${draft[item] ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border text-animeo-muted"}`}>
                  <input type="checkbox" checked={draft[item]} onChange={(event) => setDraft((current) => ({ ...current, [item]: event.target.checked }))} className="h-4 w-4 accent-[var(--theme-brand)]" />
                  {modeLabels[item]}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-animeo-muted">Motif (facultatif, pour vous)</span>
          <input type="text" value={draft.reason} maxLength={120} onChange={(event) => setDraft((current) => ({ ...current, reason: event.target.value }))} className={inputClass} placeholder="Ex. Rattrapage, urgence…" />
        </label>
      </div>
    </Modal>
  );
}
