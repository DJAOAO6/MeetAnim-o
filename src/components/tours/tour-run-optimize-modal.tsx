"use client";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatDistanceMeters, formatDurationSeconds } from "@/lib/maps/map-utils";
import type { OptimizationComparison } from "@/lib/tour-runs-actions";

type TourRunOptimizeModalProps = {
  comparison: OptimizationComparison;
  applying: boolean;
  onApply: () => void;
  onDismiss: () => void;
};

export function TourRunOptimizeModal({ comparison, applying, onApply, onDismiss }: TourRunOptimizeModalProps) {
  const gainDistance = comparison.current.distanceMeters - comparison.proposed.distanceMeters;
  const gainDuration = comparison.current.durationSeconds - comparison.proposed.durationSeconds;

  return (
    <Modal
      title="Proposition d’optimisation"
      onClose={onDismiss}
      size="md"
      summary={
        gainDistance > 0 || gainDuration > 0
          ? <p className="text-sm font-semibold text-animeo-positive">Gain : −{formatDistanceMeters(Math.max(gainDistance, 0))} · −{formatDurationSeconds(Math.max(gainDuration, 0))}</p>
          : <p className="text-sm text-animeo-muted">Votre ordre est déjà optimal, ou presque.</p>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onDismiss}>Garder mon ordre</Button>
          <Button onClick={onApply} disabled={applying}>{applying ? "Application…" : "Appliquer la proposition"}</Button>
        </>
      }
    >
      <div className="grid grid-cols-2 divide-x divide-animeo-border-soft">
        <div className="pr-4">
          <p className="text-sm text-animeo-muted">Votre tournée</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-animeo-dark">{formatDistanceMeters(comparison.current.distanceMeters)}</p>
          <p className="text-sm tabular-nums text-animeo-muted">{formatDurationSeconds(comparison.current.durationSeconds)} de route</p>
        </div>
        <div className="pl-4">
          <p className="text-sm text-animeo-muted">Proposition</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-animeo-dark">{formatDistanceMeters(comparison.proposed.distanceMeters)}</p>
          <p className="text-sm tabular-nums text-animeo-muted">{formatDurationSeconds(comparison.proposed.durationSeconds)} de route</p>
        </div>
      </div>

      {comparison.unassigned.length > 0 ? (
        <p className="mt-4 text-sm font-medium text-animeo-danger">{comparison.unassigned.length} arrêt(s) n’ont pas pu être placés dans la fenêtre horaire disponible et resteront à leur position actuelle.</p>
      ) : null}
    </Modal>
  );
}
