"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAppointments } from "@/components/appointments/appointments-context";
import { useCurrentUser } from "@/components/auth/current-user-provider";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/auth/permissions";
import { requestClientMatchesAction, type RequestClientMatch } from "@/lib/appointments-actions";
import { notify } from "@/lib/notify";
import type { Appointment } from "@/data/appointments";

const reasonLabel: Record<RequestClientMatch["reason"], string> = {
  email: "même e-mail",
  phone: "même téléphone",
  name: "nom presque identique",
};

/**
 * Option C (décision de Loïc, 2026-12-17) : une demande en ligne dont la
 * fiche ressemble à un client déjà connu le dit, et propose de rattacher.
 * La page publique ne rattache jamais seule (RGPD-16) : c'est le
 * professionnel qui confirme.
 */
export function RequestClientMatchNotice({ appointment }: { appointment: Appointment }) {
  const { attachRequestClient } = useAppointments();
  const canMerge = hasPermission(useCurrentUser(), "DELETE_CLIENTS");
  const key = appointment.status === "pending" && appointment.clientId ? `${appointment.id}:${appointment.clientId}` : "";
  const [result, setResult] = useState<{ key: string; matches: RequestClientMatch[] }>({ key: "", matches: [] });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!key) return;
    let live = true;
    void requestClientMatchesAction(appointment.id)
      .then((matches) => { if (live) setResult({ key, matches }); })
      .catch(() => {});
    return () => { live = false; };
    // `key` résume le rendez-vous et sa fiche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const matches = key && result.key === key ? result.matches : [];
  if (matches.length === 0) return null;

  async function attach(match: RequestClientMatch) {
    setBusy(true);
    const outcome = await attachRequestClient(appointment.id, match.id).catch(() => ({ ok: false, error: "Le rattachement n’a pas abouti. Vérifiez la connexion et réessayez." }));
    setBusy(false);
    if (!outcome.ok) {
      notify.error(outcome.error ?? "Le rattachement n’a pas abouti.");
      return;
    }
    notify.success(`Demande rattachée à la fiche de ${match.name}`);
  }

  return (
    <div role="status" data-testid="request-client-match" className="mt-4 rounded-xl border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm text-animeo-dark">
      <p className="font-bold">{matches.length === 1 ? "Ce client semble déjà avoir une fiche" : "Ce client semble déjà avoir une fiche, parmi celles-ci"}</p>
      <ul className="mt-2 space-y-2">
        {matches.map((match) => (
          <li key={match.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="font-semibold">{match.name}</span>
              {match.city ? ` · ${match.city}` : ""}
              <span className="text-animeo-muted"> · {reasonLabel[match.reason]}{match.archived ? ", fiche archivée" : ""}</span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Link href={`/dashboard/clients/${match.id}`} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-xs font-semibold text-animeo-dark hover:bg-animeo-soft">
                Voir la fiche
              </Link>
              {canMerge ? (
                <Button type="button" size="sm" disabled={busy} onClick={() => void attach(match)} aria-label={`Rattacher la demande à la fiche de ${match.name}`}>
                  {busy ? "Rattachement…" : "Rattacher"}
                </Button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {canMerge ? <p className="mt-2 text-xs text-animeo-muted">Rattacher réunit les deux fiches : la demande, l’animal et les coordonnées passent sur la fiche existante.</p> : null}
    </div>
  );
}
