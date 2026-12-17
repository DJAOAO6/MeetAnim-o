"use client";

import { useEffect, useState, type ReactNode } from "react";
import { findSimilarClientsAction, type SimilarClient } from "@/lib/clients-actions";
import type { ClientIdentity } from "@/lib/client-identity";

const reasonLabel: Record<SimilarClient["reason"], string> = {
  email: "même e-mail",
  phone: "même téléphone",
  name: "même nom",
};

/**
 * Fiches semblables à celle qu'on saisit (chantier 6), demandées au serveur
 * une fois la frappe arrêtée. Rien tant qu'il n'y a ni nom, ni e-mail, ni
 * téléphone.
 */
export function useSimilarClients(identity: ClientIdentity, excludeId?: string): SimilarClient[] {
  const [result, setResult] = useState<{ key: string; matches: SimilarClient[] }>({ key: "", matches: [] });
  const key = JSON.stringify([identity.firstName.trim(), identity.lastName.trim(), identity.email.trim(), identity.phone.trim(), identity.city.trim(), excludeId ?? ""]);
  const empty = !identity.lastName.trim() && !identity.email.trim() && !identity.phone.trim();

  useEffect(() => {
    if (empty) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void findSimilarClientsAction(identity, excludeId)
        .then((matches) => { if (live) setResult({ key, matches }); })
        .catch(() => {});
    }, 400);
    return () => { live = false; window.clearTimeout(timer); };
    // `key` résume `identity` et `excludeId`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, empty]);

  // Une réponse pour une saisie dépassée ne s'affiche pas.
  return !empty && result.key === key ? result.matches : [];
}

/**
 * « Ce client existe déjà » : avertit sans bloquer. Le geste proposé
 * (ouvrir la fiche, la choisir, la restaurer) dépend de l'écran.
 */
export function SimilarClientsNotice({ matches, actionsFor }: { matches: SimilarClient[]; actionsFor: (match: SimilarClient) => ReactNode }) {
  if (matches.length === 0) return null;
  const certain = matches.some((match) => match.level === "certain");
  return (
    <div role="status" data-testid="similar-clients" className="rounded-xl border border-animeo-warning-border bg-animeo-warning-soft px-4 py-3 text-sm text-animeo-dark">
      <p className="font-bold">{certain ? "Ce client existe déjà" : "Ce client existe peut-être déjà"}</p>
      <ul className="mt-2 space-y-2">
        {matches.map((match) => (
          <li key={match.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="font-semibold">{match.name}</span>
              {match.city ? ` · ${match.city}` : ""}
              <span className="text-animeo-muted"> · {reasonLabel[match.reason]}{match.archived ? ", fiche archivée" : ""}</span>
            </span>
            <span className="flex flex-wrap gap-2">{actionsFor(match)}</span>
          </li>
        ))}
      </ul>
      {certain ? null : <p className="mt-2 text-xs text-animeo-muted">Une autre personne du même nom ? Vous pouvez créer la fiche.</p>}
    </div>
  );
}
