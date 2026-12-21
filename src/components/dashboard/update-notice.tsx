"use client";

import { useState } from "react";
import { ChevronDown, RefreshCw, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reloadPage } from "@/components/ui/unsaved-changes-warning";

/**
 * « Nouvelle mise à jour disponible » : le détail reste replié, et rien ne se
 * recharge sans un clic. Réduite, l'annonce devient une pastille plutôt que de
 * disparaître : tant que la page n'est pas rechargée, les nouvelles demandes
 * n'arrivent plus toutes seules.
 */
export function UpdateNotice({ items }: { items: string[] }) {
  const [reduced, setReduced] = useState(false);
  const [open, setOpen] = useState(false);
  const place = "fixed left-1/2 top-[4.5rem] z-40 -translate-x-1/2 md:top-[var(--content-top)]";

  if (reduced) {
    return (
      <div className={place}>
        <button type="button" onClick={reloadPage} className="anim-pop inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border border-animeo-border bg-animeo-surface px-4 text-sm font-semibold text-animeo-dark shadow-menu hover:bg-animeo-soft">
          <RefreshCw aria-hidden="true" className="h-4 w-4 text-animeo" />
          Recharger pour mettre à jour
        </button>
      </div>
    );
  }

  return (
    <div className={`${place} w-[min(27rem,calc(100vw-2rem))]`}>
      <section role="status" aria-label="Mise à jour" data-testid="update-notice" className="anim-pop rounded-xl border border-animeo-border bg-animeo-surface p-4 text-animeo-dark shadow-menu">
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-animeo-soft text-animeo"><Sparkles className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Nouvelle mise à jour disponible</p>
            <p className="mt-0.5 text-sm text-animeo-muted">Terminez votre saisie, puis rechargez la page.</p>
          </div>
          <button type="button" onClick={() => setReduced(true)} aria-label="Plus tard" title="Plus tard" className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-animeo-muted hover:text-animeo-dark">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button type="button" onClick={reloadPage} icon={<RefreshCw aria-hidden="true" className="h-4 w-4" />}>Recharger la page</Button>
          {items.length > 0 ? (
            <button type="button" onClick={() => setOpen((current) => !current)} aria-expanded={open} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-animeo-muted hover:text-animeo-dark">
              {open ? "Voir moins" : "Voir plus"}
              <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
          ) : null}
        </div>
        {open ? (
          <ul className="anim-fold mt-3 list-disc space-y-1.5 border-t border-animeo-border-soft pl-5 pt-3 text-sm text-animeo-text">
            {items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
