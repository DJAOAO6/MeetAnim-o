"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Modal, ModalSection } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { SectorMap } from "@/components/sectors/sector-map";
import { draftFromPerimeter, draftPerimeter, draftToSectorInput, EMPTY_DRAFT, PerimeterPicker, type PerimeterDraft } from "@/components/sectors/perimeter-picker";
import type { Point, SectorPerimeter } from "@/lib/interventions";
import { saveSectorAction } from "@/lib/sectors-actions";
import { clientsInPerimeter, hourLabel, longDateLabel, perimeterSummary, type InterventionView, type OccurrenceView, type SectorMapClient, type SectorView } from "@/lib/sectors-shared";

type Props = {
  sector: SectorView | null;
  interventions: InterventionView[];
  upcoming: OccurrenceView[];
  clients: SectorMapClient[];
  cabinet: Point | null;
  onClose: () => void;
};

function samePerimeter(a: SectorPerimeter | null, b: SectorPerimeter | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === "RADIUS" && b.kind === "RADIUS") return a.radiusKm === b.radiusKm && a.center.lat === b.center.lat && a.center.lng === b.center.lng;
  return a.kind !== "RADIUS" && b.kind !== "RADIUS" && a.code === b.code;
}

export function SectorModal({ sector, interventions, upcoming, clients, cabinet, onClose }: Props) {
  const router = useRouter();
  const [name, setName] = useState(sector?.name ?? "");
  const [draft, setDraft] = useState<PerimeterDraft>(sector ? draftFromPerimeter(sector.perimeter) : EMPTY_DRAFT);
  const [scope, setScope] = useState<"new-only" | "chosen">("new-only");
  const [chosen, setChosen] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const perimeter = draftPerimeter(draft);
  const changed = Boolean(sector) && !samePerimeter(perimeter, sector?.perimeter ?? null);
  const nextDates = new Map<string, string>();
  for (const occurrence of upcoming) if (!nextDates.has(occurrence.interventionId)) nextDates.set(occurrence.interventionId, occurrence.dateId);
  const future = interventions.filter((item) => nextDates.has(item.id));
  const clientCount = clientsInPerimeter(clients, perimeter);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const input = draftToSectorInput(draft, name);
    if (!input) return setError("Choisissez un lieu et la forme du secteur.");
    setPending(true);
    try {
      const result = await saveSectorAction({ ...input, id: sector?.id, applyTo: changed && scope === "chosen" ? chosen : [], force: warnings !== null });
      if (result.ok) {
        router.refresh();
        onClose();
      } else if (result.confirm?.length) setWarnings(result.confirm);
      else setError(result.error);
    } catch {
      setError("L’enregistrement n’a pas abouti. Vérifiez votre connexion et réessayez.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={sector ? "Modifier le secteur" : "Nouveau secteur"}
      size="xl"
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <Button type="button" variant="secondary" data-cancel onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={pending}>{pending ? "Enregistrement…" : warnings ? "Enregistrer quand même" : sector ? "Enregistrer" : "Créer le secteur"}</Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
        <div className="min-w-0 space-y-6">
          <ModalSection title="Secteur">
            <div className="space-y-4">
              <label className="block">
                <span className="mb-2 block text-sm font-bold text-animeo-dark">Nom</span>
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder={draft.place ? `${draft.place.label} et alentours` : "Yvetot et alentours"} className="h-11 w-full rounded-md border border-animeo-border-strong bg-animeo-surface px-3.5 text-sm text-animeo-dark outline-none transition focus:border-animeo" />
              </label>
              <PerimeterPicker draft={draft} onChange={(next) => { setDraft(next); setWarnings(null); }} />
            </div>
          </ModalSection>

          {changed && future.length > 0 ? (
            <ModalSection title="Interventions déjà programmées">
              <p className="mb-3 text-sm text-animeo-muted">Elles gardent le périmètre avec lequel elles ont été programmées, sauf celles que vous choisissez.</p>
              <div className="space-y-2">
                <label className="flex items-center gap-2.5 text-sm text-animeo-dark handheld:min-h-11">
                  <input type="radio" checked={scope === "new-only"} onChange={() => { setScope("new-only"); setWarnings(null); }} className="accent-animeo" />
                  Seulement les prochaines programmations
                </label>
                <label className="flex items-center gap-2.5 text-sm text-animeo-dark handheld:min-h-11">
                  <input type="radio" checked={scope === "chosen"} onChange={() => { setScope("chosen"); setWarnings(null); }} className="accent-animeo" />
                  Aussi ces interventions à venir :
                </label>
                {scope === "chosen" ? (
                  <ul className="space-y-1.5 pl-7">
                    {future.map((item) => (
                      <li key={item.id}>
                        <label className="flex items-center gap-2.5 text-sm text-animeo-dark handheld:min-h-11">
                          <input
                            type="checkbox"
                            checked={chosen.includes(item.id)}
                            onChange={(event) => { setChosen((current) => (event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))); setWarnings(null); }}
                            className="accent-animeo"
                          />
                          {longDateLabel(nextDates.get(item.id) as string, false)}, {hourLabel(item.start)} – {hourLabel(item.end)}
                          {item.recurrence !== "Une seule fois" ? <span className="text-animeo-muted">({item.recurrence.toLowerCase()})</span> : null}
                        </label>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </ModalSection>
          ) : null}
        </div>

        <div className="min-w-0 space-y-3">
          <div className="relative h-[260px] lg:h-[340px]">
            <SectorMap
              focus={perimeter}
              clients={clients}
              cabinet={cabinet}
              heightClassName="h-full"
              onRadiusChange={draft.shape === "radius" ? (km, phase) => { if (phase === "commit") setDraft((current) => ({ ...current, radiusKm: Math.max(1, Math.min(150, Math.round(km))) })); } : undefined}
              handleKey={draft.place?.center ? Math.round(draft.place.center.lat * 1e5) : 0}
            />
          </div>
          {perimeter ? <p className="text-sm text-animeo-dark"><strong className="tabular-nums">{clientCount}</strong> client{clientCount > 1 ? "s" : ""} dans ce secteur · <span className="text-animeo-muted">{perimeterSummary(perimeter)}</span></p> : null}
          {warnings ? (
            <ul className="space-y-1.5 rounded-lg border border-animeo-warning-border bg-animeo-warning-soft px-3.5 py-3 text-sm text-animeo-dark" role="alert">
              {warnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          ) : null}
          {error ? <p className="text-sm font-semibold text-animeo-danger" role="alert">{error}</p> : null}
        </div>
      </div>
    </Modal>
  );
}
