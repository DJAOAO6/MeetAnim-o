"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Barre de sélection, la même partout (Clients, Relances, Carte ; demande de
 * Loïc, 2026-12-17 : « le pro va être perdu » si chaque page a la sienne).
 *
 * - Le nombre sélectionné à gauche, un détail court à côté s'il y a lieu
 *   (« 3 à envoyer »).
 * - « Désélectionner » toujours en premier à droite, puis les actions de la
 *   page, l'action principale en dernier.
 * - Ordinateur : collée sous l'en-tête quand la liste défile (`sticky`), ou
 *   à sa place (`inline`, carte). Téléphone : posée au-dessus de la barre
 *   d'onglets ; la page prévoit un dégagement (SelectionBarSpacer).
 */
export function SelectionBar({ count, noun, plural, detail, onClear, children, placement = "sticky", narrow = false, testId }: {
  count: number;
  /** « client », « rappel » : accordé selon le nombre. */
  noun: string;
  /** Pluriel irrégulier (par défaut : noun + « s »). */
  plural?: string;
  detail?: string;
  onClear: () => void;
  /** Actions de la page, l'action principale en dernier. */
  children?: ReactNode;
  placement?: "sticky" | "inline";
  /** Sur tablette au doigt, la liste est une colonne étroite : deux rangées, icônes seules. */
  narrow?: boolean;
  testId?: string;
}) {
  const many = count > 1;
  // `inline` (carte) : à sa place sur toutes les largeurs ; sur téléphone,
  // la carte a déjà son panneau en bas.
  const position = placement === "sticky"
    ? "max-md:fixed max-md:inset-x-3 max-md:bottom-[calc(var(--bottom-nav-top)+0.75rem)] md:sticky md:top-[var(--content-top)] md:mb-4"
    : "flex-wrap";
  return (
    <div
      role="region"
      aria-label="Sélection"
      data-testid={testId}
      data-selection-bar={placement === "sticky" ? "" : undefined}
      className={`z-30 flex items-center gap-2 rounded-lg bg-animeo-dark px-3 py-2 text-white shadow-[0_12px_32px_rgb(var(--theme-shadow-rgb)/0.22)] md:justify-between md:px-4 md:py-3 ${position} ${narrow ? "md:handheld:flex-wrap md:handheld:px-3 md:handheld:py-2" : ""}`}
    >
      <p className="min-w-0 flex-1 truncate text-sm font-medium md:flex-none md:text-base">
        {count} <span className="max-[359px]:sr-only">{many ? (plural ?? `${noun}s`) : noun}</span>
        {/* Téléphone étroit : le nombre entier plutôt qu'un mot coupé. */}
        <span className="max-[429px]:sr-only"> sélectionné{many ? "s" : ""}</span>
        {detail ? <span className="font-normal text-white/80"> · {detail}</span> : null}
      </p>
      <div className="flex shrink-0 flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClear} aria-label="Désélectionner" icon={<X aria-hidden="true" className="h-4 w-4" />} className="max-md:px-3 handheld:min-w-11">
          <span className={`max-md:hidden ${narrow ? "md:handheld:hidden" : ""}`}>Désélectionner</span>
        </Button>
        {children}
      </div>
    </div>
  );
}

/** Dégagement sous la liste, sur téléphone, pour que la barre ne cache pas la dernière ligne. */
export function SelectionBarSpacer() {
  return <div aria-hidden="true" className="h-20 md:hidden" />;
}
