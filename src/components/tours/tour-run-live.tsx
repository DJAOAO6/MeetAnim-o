"use client";

import { Check, Map as MapIcon, Navigation, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SpeciesGlyph } from "@/components/ui/species-avatar";
import { toTelHref } from "@/lib/phone";
import type { TourStopView } from "@/lib/tour-runs";

/**
 * Lot 3 (A17) : la tournée « En route », sur téléphone. Le prochain arrêt en
 * grand, avec les trois gestes du terrain (y aller, appeler, terminer), puis
 * la liste des arrêts. Rien de neuf côté serveur : « Consultation terminée »
 * passe par la même action que la timeline et l'agenda.
 */
export function TourRunLive({ stops, completingId, onComplete, onShowMap }: {
  stops: TourStopView[];
  completingId: string | null;
  onComplete: (stopId: string, appointmentId: string) => void;
  onShowMap: () => void;
}) {
  const visits = stops.filter((stop) => stop.appointmentId);
  const nextIndex = visits.findIndex((stop) => !stop.completedAt);
  const next = nextIndex >= 0 ? visits[nextIndex] : null;

  return (
    <div className="space-y-3" data-testid="tour-run-live">
      {next ? (
        <Card className="border-2 border-animeo p-4">
          <p className="text-xs font-semibold text-animeo">Prochain arrêt · {nextIndex + 1} sur {visits.length}</p>
          <div className="mt-1 flex items-baseline gap-3">
            {next.arrivalTime ? <span className="text-2xl font-bold tabular-nums text-animeo-dark">{next.arrivalTime}</span> : null}
            <span className="flex min-w-0 items-center gap-1.5 font-semibold text-animeo-dark">
              <SpeciesGlyph species={next.animalSpecies} className="h-4 w-4 shrink-0 text-animeo-muted" />
              <span className="truncate">{next.label}</span>
            </span>
          </div>
          {next.address ? <p className="mt-0.5 text-sm text-animeo-muted">{next.address}</p> : null}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <StopLink href={directionsHref(next)} icon={<Navigation aria-hidden="true" className="h-4 w-4" />} label="Y aller" external />
            <StopLink href={next.phone ? toTelHref(next.phone) ?? undefined : undefined} icon={<Phone aria-hidden="true" className="h-4 w-4" />} label="Appeler" />
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onComplete(next.id, next.appointmentId!)}
            disabled={completingId === next.id}
            icon={<Check aria-hidden="true" className="h-4 w-4" />}
            className="mt-2 min-h-12 w-full"
          >
            {completingId === next.id ? "Enregistrement…" : "Consultation terminée"}
          </Button>
        </Card>
      ) : (
        <Card className="p-4">
          <p className="font-semibold text-animeo-dark">{visits.length === 0 ? "Aucun rendez-vous sur cette tournée." : "Tous les arrêts sont terminés."}</p>
        </Card>
      )}

      {visits.length > 0 ? (
        <Card className="overflow-hidden">
          <ol aria-label="Arrêts de la tournée" className="divide-y divide-animeo-border-soft">
            {visits.map((stop, index) => {
              const done = Boolean(stop.completedAt);
              const isNext = next?.id === stop.id;
              return (
                <li key={stop.id} aria-current={isNext ? "step" : undefined} className={`flex items-center gap-3 px-4 py-3 ${done ? "opacity-60" : ""}`}>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${done ? "bg-animeo-positive text-white" : isNext ? "bg-animeo text-white" : "border border-animeo-border text-animeo-dark"}`}>
                    {done ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : index + 1}
                    <span className="sr-only">{done ? ` terminé à ${stop.completedAt}` : ""}</span>
                  </span>
                  <span className="w-11 shrink-0 text-sm font-semibold tabular-nums text-animeo-dark">{stop.arrivalTime ?? "—"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-animeo-dark">{stop.label}</span>
                    {stop.address ? <span className="block truncate text-xs text-animeo-muted">{stop.address}</span> : null}
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      ) : null}

      <Button type="button" variant="secondary" onClick={onShowMap} icon={<MapIcon aria-hidden="true" className="h-4 w-4" />} className="w-full">
        Voir sur la carte
      </Button>
    </div>
  );
}

function directionsHref(stop: TourStopView): string | undefined {
  if (stop.latitude != null && stop.longitude != null) return `https://www.google.com/maps/dir/?api=1&destination=${stop.latitude},${stop.longitude}`;
  if (stop.address) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(stop.address)}`;
  return undefined;
}

function StopLink({ href, icon, label, external = false }: { href?: string; icon: React.ReactNode; label: string; external?: boolean }) {
  const className = "flex min-h-12 items-center justify-center gap-2 rounded-lg border border-animeo-border bg-animeo-surface text-sm font-medium text-animeo-dark transition hover:border-animeo";
  if (!href) return <span aria-disabled="true" className={`${className} opacity-50`}>{icon}{label}</span>;
  return (
    <a href={href} className={className} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {icon}{label}
    </a>
  );
}
