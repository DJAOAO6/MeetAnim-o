"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal, ModalSection } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { DateInput, TimeInput } from "@/components/ui/date-time-input";
import { SectorMap } from "@/components/sectors/sector-map";
import { draftPerimeter, draftToSectorInput, EMPTY_DRAFT, PerimeterPicker, type PerimeterDraft } from "@/components/sectors/perimeter-picker";
import { pointInPerimeter, type InterventionPolicy, type Point } from "@/lib/interventions";
import { saveInterventionAction } from "@/lib/sectors-actions";
import { hourLabel, longDateLabel, minutesOf, perimeterSentence, RECURRENCE_OPTIONS, TIME_PRESETS, type InterventionView, type SectorMapClient, type SectorView } from "@/lib/sectors-shared";
import type { TourRecurrence } from "@/data/tours";

export type PlanPrefill = {
  /** Intervention à modifier ; absent pour une nouvelle (ou une copie). */
  intervention?: InterventionView;
  sectorId?: string;
  date?: string;
};

type Props = {
  sectors: SectorView[];
  clients: SectorMapClient[];
  cabinet: Point | null;
  prefill: PlanPrefill;
  /** « Dupliquer » : les réglages de l'intervention, sans son identifiant ni sa date. */
  duplicate?: boolean;
  onClose: () => void;
};

const fieldClassName = "min-h-11 w-full rounded-md border border-animeo-border-strong bg-animeo-surface px-3 text-sm text-animeo-dark";

const recurrenceShort: Record<TourRecurrence, string> = {
  "Une seule fois": "une seule fois",
  "Toutes les semaines": "toutes les semaines",
  "Toutes les deux semaines": "toutes les deux semaines",
  "Tous les mois": "tous les mois",
};

export function PlanInterventionModal({ sectors, clients, cabinet, prefill, duplicate = false, onClose }: Props) {
  const router = useRouter();
  const source = prefill.intervention;
  const editing = Boolean(source) && !duplicate;

  const [sectorMode, setSectorMode] = useState<"saved" | "new">(sectors.length > 0 ? "saved" : "new");
  const [sectorId, setSectorId] = useState(source?.sectorId ?? prefill.sectorId ?? sectors[0]?.id ?? "");
  const [draft, setDraft] = useState<PerimeterDraft>(EMPTY_DRAFT);
  const [sectorName, setSectorName] = useState("");
  const [date, setDate] = useState(duplicate ? "" : source?.dateId ?? prefill.date ?? "");
  const [start, setStart] = useState(source?.start ?? TIME_PRESETS.day.start);
  const [end, setEnd] = useState(source?.end ?? TIME_PRESETS.day.end);
  const [recurrence, setRecurrence] = useState<TourRecurrence>(source?.recurrence ?? "Une seule fois");
  const [until, setUntil] = useState(source?.recurrenceUntil ?? "");
  const [policy, setPolicy] = useState<InterventionPolicy>(source?.policy ?? "PRIORITY");
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [pending, setPending] = useState<"publish" | "draft" | null>(null);

  const savedSector = sectors.find((sector) => sector.id === sectorId) ?? null;
  // En modification sans changer de secteur, l'aperçu garde le périmètre programmé.
  const perimeter = sectorMode === "saved"
    ? (editing && source && source.sectorId === sectorId ? source.perimeter : savedSector?.perimeter ?? null)
    : draftPerimeter(draft);
  const clientCount = useMemo(() => (perimeter ? clients.filter((client) => pointInPerimeter(client, perimeter)).length : 0), [clients, perimeter]);
  const timesValid = /^\d{2}:\d{2}$/.test(start) && /^\d{2}:\d{2}$/.test(end) && minutesOf(end) > minutesOf(start);

  // Un réglage change : les avertissements déjà lus ne valent plus.
  function changed<T>(setter: (value: T) => void) {
    return (value: T) => { setter(value); setWarnings(null); setError(null); };
  }

  async function submit(publish: boolean, event?: FormEvent) {
    event?.preventDefault();
    setError(null);
    if (sectorMode === "saved" && !savedSector) return setError("Choisissez un secteur.");
    const newSector = sectorMode === "new" ? draftToSectorInput(draft, sectorName) : null;
    if (sectorMode === "new" && !newSector) return setError("Choisissez un lieu et la forme du secteur.");
    if (!date) return setError("Choisissez une date.");
    if (!timesValid) return setError("L’heure de fin doit être après l’heure de début.");
    setPending(publish ? "publish" : "draft");
    try {
      const result = await saveInterventionAction({
        id: editing ? source?.id : undefined,
        sectorId: sectorMode === "saved" ? sectorId : null,
        newSector,
        date,
        start,
        end,
        recurrence,
        recurrenceUntil: recurrence === "Une seule fois" ? null : until || null,
        policy,
        publish,
        note: source?.note,
        force: warnings !== null,
      });
      if (result.ok) {
        router.refresh();
        onClose();
      } else if (result.confirm?.length) {
        setWarnings(result.confirm);
      } else {
        setError(result.error);
      }
    } catch {
      setError("L’enregistrement n’a pas abouti. Vérifiez votre connexion et réessayez.");
    } finally {
      setPending(null);
    }
  }

  const presetActive = (key: keyof typeof TIME_PRESETS) => TIME_PRESETS[key].start === start && TIME_PRESETS[key].end === end;
  const confirmSuffix = warnings ? " quand même" : "";

  return (
    <Modal
      title={editing ? "Modifier l’intervention" : "Planifier une intervention"}
      meta="Le lieu, le jour, et qui peut réserver."
      size="xl"
      onClose={onClose}
      onSubmit={(event) => submit(true, event)}
      footer={
        <>
          <Button type="button" variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
          <Button type="button" variant="secondary" disabled={pending !== null} onClick={() => submit(false)}>
            {pending === "draft" ? "Enregistrement…" : `Enregistrer sans publier${confirmSuffix}`}
          </Button>
          <Button type="submit" disabled={pending !== null}>
            {pending === "publish" ? "Enregistrement…" : `Enregistrer et publier${confirmSuffix}`}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
        <div className="min-w-0 space-y-6">
          <ModalSection title="1 · Secteur">
            {sectors.length > 0 ? (
              <div role="radiogroup" aria-label="Secteur enregistré ou nouveau" className="mb-4 inline-flex rounded-lg border border-animeo-border bg-animeo-surface-alt p-1">
                {(["saved", "new"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={sectorMode === mode}
                    onClick={() => changed(setSectorMode)(mode)}
                    className={`min-h-10 rounded-md px-3.5 text-sm font-semibold transition ${sectorMode === mode ? "bg-animeo-surface text-animeo-dark shadow-sm" : "text-animeo-muted hover:text-animeo-dark"}`}
                  >
                    {mode === "saved" ? "Un secteur enregistré" : "Nouveau secteur"}
                  </button>
                ))}
              </div>
            ) : null}
            {sectorMode === "saved" ? (
              <div>
                <label htmlFor="plan-sector" className="mb-2 block text-sm font-bold text-animeo-dark">Secteur</label>
                <select id="plan-sector" value={sectorId} onChange={(event) => changed(setSectorId)(event.target.value)} className={fieldClassName}>
                  {sectors.map((sector) => <option key={sector.id} value={sector.id}>{sector.name}</option>)}
                </select>
                {editing && source && source.sectorId === sectorId && savedSector && savedSector.version !== source.sectorVersion ? (
                  <span className="mt-1.5 block text-sm text-animeo-muted">Le secteur a changé depuis : cette intervention garde le périmètre avec lequel elle a été programmée.</span>
                ) : null}
              </div>
            ) : (
              <div className="space-y-4">
                <PerimeterPicker draft={draft} onChange={(next) => { setDraft(next); setWarnings(null); }} />
                <label className="block">
                  <span className="mb-2 block text-sm font-bold text-animeo-dark">Nom du secteur <span className="font-normal text-animeo-muted">(facultatif)</span></span>
                  <input value={sectorName} onChange={(event) => setSectorName(event.target.value)} maxLength={80} placeholder={draft.place ? `${draft.place.label} et alentours` : "Yvetot et alentours"} className={fieldClassName} />
                  <span className="mt-1.5 block text-sm text-animeo-muted">Le secteur est enregistré pour vos prochaines interventions.</span>
                </label>
              </div>
            )}
          </ModalSection>

          <ModalSection title="2 · Date et horaires">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <label className="col-span-2 block sm:col-span-1">
                <span className="mb-2 block text-sm font-bold text-animeo-dark">Le</span>
                <DateInput value={date} onChange={(event) => changed(setDate)(event.target.value)} className={fieldClassName} />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-animeo-dark">De</span>
                <TimeInput value={start} onChange={(event) => changed(setStart)(event.target.value)} className={fieldClassName} />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-animeo-dark">À</span>
                <TimeInput value={end} onChange={(event) => changed(setEnd)(event.target.value)} className={fieldClassName} />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(Object.keys(TIME_PRESETS) as (keyof typeof TIME_PRESETS)[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={presetActive(key)}
                  onClick={() => { changed(setStart)(TIME_PRESETS[key].start); setEnd(TIME_PRESETS[key].end); }}
                  className={`min-h-10 rounded-full border px-3.5 text-sm font-medium transition ${presetActive(key) ? "border-animeo bg-animeo-soft text-animeo-dark" : "border-animeo-border bg-animeo-surface text-animeo-muted hover:text-animeo-dark"}`}
                >
                  {TIME_PRESETS[key].label}
                </button>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-animeo-dark">Répéter</span>
                <select value={recurrence} onChange={(event) => changed(setRecurrence)(event.target.value as TourRecurrence)} className={fieldClassName}>
                  {RECURRENCE_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
              {recurrence !== "Une seule fois" ? (
                <label className="block">
                  <span className="mb-2 block text-sm font-bold text-animeo-dark">Jusqu’au <span className="font-normal text-animeo-muted">(facultatif)</span></span>
                  <DateInput value={until} onChange={(event) => changed(setUntil)(event.target.value)} className={fieldClassName} />
                </label>
              ) : null}
            </div>
          </ModalSection>

          <ModalSection title="3 · Qui peut réserver ces créneaux">
            <div className="grid gap-2">
              <PolicyOption
                checked={policy === "PRIORITY"}
                onSelect={() => changed(setPolicy)("PRIORITY")}
                title="Secteur prioritaire"
                text="Mis en avant pour les clients du secteur ; les autres peuvent aussi réserver."
              />
              <PolicyOption
                checked={policy === "EXCLUSIVE"}
                onSelect={() => changed(setPolicy)("EXCLUSIVE")}
                title="Secteur exclusif"
                text="Seulement les consultations à domicile dans le secteur."
              />
            </div>
          </ModalSection>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="relative h-[260px] lg:h-[340px]">
            <SectorMap
              focus={perimeter}
              clients={clients}
              cabinet={cabinet}
              heightClassName="h-full"
              onRadiusChange={sectorMode === "new" && draft.shape === "radius" ? (km, phase) => { if (phase === "commit") setDraft((current) => ({ ...current, radiusKm: Math.max(1, Math.min(150, Math.round(km))) })); } : undefined}
              handleKey={draft.place?.center ? Math.round(draft.place.center.lat * 1e5) : 0}
            />
            {perimeter ? (
              <p className="pointer-events-none absolute left-3 top-3 z-[500] rounded-lg bg-animeo-surface/95 px-3 py-2 text-sm shadow-sm">
                <strong className="tabular-nums text-animeo-dark">{clientCount} client{clientCount > 1 ? "s" : ""}</strong>
                <span className="text-animeo-muted"> dans ce secteur</span>
              </p>
            ) : null}
          </div>

          <section aria-labelledby="plan-recap" className="rounded-xl border border-animeo-border bg-animeo-surface-alt p-4">
            <h3 id="plan-recap" className="text-sm font-bold text-animeo-dark">Récapitulatif</h3>
            <p className="mt-2 text-sm text-animeo-dark">
              {date ? longDateLabel(date) : "Date à choisir"}
              {timesValid ? `, ${hourLabel(start)} – ${hourLabel(end)}` : ""}
              {perimeter ? <> · {perimeterSentence(perimeter)}</> : null}
              <span className="text-animeo-muted"> · {policy === "EXCLUSIVE" ? "secteur exclusif" : "prioritaire"} · {recurrenceShort[recurrence]}</span>
            </p>
            {timesValid ? (
              <p className="mt-2 text-sm text-animeo-muted">Le cabinet sera fermé aux réservations de {hourLabel(start)} à {hourLabel(end)} {recurrence === "Une seule fois" ? "ce jour-là" : "ces jours-là"}. Une fermeture déjà posée l’emporte toujours.</p>
            ) : null}
            {warnings ? (
              <ul className="mt-3 space-y-1.5 rounded-lg border border-animeo-warning-border bg-animeo-warning-soft px-3.5 py-3 text-sm text-animeo-dark" role="alert" data-testid="plan-warnings">
                {warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            ) : null}
            <p className="mt-3 text-sm text-animeo-muted">Publiée, l’intervention ouvre ces créneaux sur votre page de réservation. Non publiée, elle reste visible ici seulement.</p>
          </section>
          {error ? <p className="text-sm font-semibold text-animeo-danger" role="alert">{error}</p> : null}
        </div>
      </div>
    </Modal>
  );
}

function PolicyOption({ checked, onSelect, title, text }: { checked: boolean; onSelect: () => void; title: string; text: string }) {
  return (
    <label className={`flex cursor-pointer gap-3 rounded-lg border px-3.5 py-3 transition ${checked ? "border-animeo bg-animeo-soft" : "border-animeo-border bg-animeo-surface hover:border-animeo-border-strong"}`}>
      <input type="radio" name="intervention-policy" checked={checked} onChange={onSelect} className="mt-1 accent-animeo" />
      <span>
        <span className="block text-sm font-bold text-animeo-dark">{title}</span>
        <span className="block text-sm text-animeo-muted">{text}</span>
      </span>
    </label>
  );
}
