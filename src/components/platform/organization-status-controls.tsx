"use client";

import { useState, useTransition } from "react";
import { cancelOrganizationDeletionAction, reactivateOrganizationAction, suspendOrganizationAction } from "@/lib/platform/organization-actions";
import { OrganizationDeletionDialog } from "@/components/platform/organization-deletion-dialog";
import { Button } from "@/components/ui/button";

const dateFormatter = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });

/**
 * Zone de danger d'un espace (refonte A31) : suspendre (motif obligatoire,
 * inscrit au journal) ou réactiver ; supprimer (programmé à 7 jours ou
 * immédiat, nom exact à taper) ou annuler une suppression programmée.
 * Les confirmations sont celles d'avant : seule la présentation change.
 */
export function OrganizationStatusControls({ organizationId, organizationName, suspendedAt, deletionScheduledFor, ownSpace }: {
  organizationId: string;
  organizationName: string;
  suspendedAt: string | null;
  deletionScheduledFor: string | null;
  /** L'espace du compte de plateforme lui-même : on ne s'y coupe pas. */
  ownSpace: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const reasonId = `suspend-reason-${organizationId}`;

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) return setError(result.error);
      setOpen(false);
      setReason("");
    });
  }

  if (ownSpace) {
    return (
      <section aria-label="Zone de danger" className="rounded-xl border border-animeo-border bg-animeo-surface p-5 text-sm text-animeo-muted sm:p-6">
        C’est votre propre espace : il ne se suspend ni ne se supprime d’ici.
      </section>
    );
  }

  return (
    <section aria-label="Zone de danger" className="rounded-xl border border-animeo-danger-border bg-animeo-surface p-5 sm:p-6">
      <h3 className="text-base font-semibold text-animeo-danger">Zone de danger</h3>

      <div className="flex flex-wrap items-center gap-3 border-b border-animeo-danger-border/60 py-3">
        <div className="min-w-[14rem] flex-1">
          <p className="text-sm font-semibold text-animeo-dark">{suspendedAt ? "Réactiver l’espace" : "Suspendre l’espace"}</p>
          <p className="text-xs text-animeo-muted">
            {suspendedAt
              ? `Suspendu depuis le ${dateFormatter.format(new Date(suspendedAt))}. Réactiver rouvre les connexions et la page de réservation.`
              : "Plus aucune connexion ni réservation ; rien n’est effacé. Motif demandé."}
          </p>
        </div>
        {suspendedAt ? (
          deletionScheduledFor ? null : (
            <Button type="button" variant="secondary" onClick={() => run(() => reactivateOrganizationAction(organizationId))} disabled={pending}>
              {pending ? "Réactivation…" : "Réactiver"}
            </Button>
          )
        ) : open ? null : (
          <Button type="button" variant="danger" onClick={() => setOpen(true)}>Suspendre…</Button>
        )}
        {!suspendedAt && open ? (
          <div className="w-full rounded-xl border border-animeo-border bg-animeo-bg p-3">
            <label htmlFor={reasonId} className="block text-xs font-semibold text-animeo-dark">Motif de la suspension</label>
            <p className="text-xs text-animeo-muted">Inscrit au journal. Le professionnel n’en voit rien : il lit seulement « compte suspendu ».</p>
            <textarea id={reasonId} value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={300} className="mt-2 w-full rounded-lg border border-animeo-border bg-animeo-surface px-2 py-1.5 text-sm" />
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="button" variant="dangerSolid" onClick={() => run(() => suspendOrganizationAction(organizationId, reason))} disabled={pending}>
                {pending ? "Suspension…" : `Suspendre ${organizationName}`}
              </Button>
              <Button type="button" variant="secondary" onClick={() => { setOpen(false); setError(null); }} disabled={pending}>Annuler</Button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-3">
        <div className="min-w-[14rem] flex-1">
          <p className="text-sm font-semibold text-animeo-dark">Supprimer l’espace</p>
          <p className="text-xs text-animeo-muted">
            {deletionScheduledFor
              ? `Suppression prévue le ${dateFormatter.format(new Date(deletionScheduledFor))}. Elle peut encore être annulée.`
              : "Nom exact de l’espace à taper ; effacement dans 7 jours, ou immédiat avec une seconde confirmation."}
          </p>
        </div>
        {deletionScheduledFor ? (
          <Button type="button" variant="secondary" onClick={() => run(() => cancelOrganizationDeletionAction(organizationId))} disabled={pending}>
            {pending ? "Annulation…" : "Annuler la suppression"}
          </Button>
        ) : (
          <Button type="button" variant="dangerSolid" onClick={() => setDeleting(true)}>Supprimer l’espace…</Button>
        )}
      </div>

      {error ? <p role="alert" className="mt-2 text-xs font-bold text-animeo-danger">{error}</p> : null}
      {deleting ? <OrganizationDeletionDialog organizationId={organizationId} organizationName={organizationName} onClose={() => setDeleting(false)} /> : null}
    </section>
  );
}
