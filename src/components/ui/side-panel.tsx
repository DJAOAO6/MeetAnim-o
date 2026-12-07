"use client";

import { useEffect, useId, type ReactNode } from "react";
import { useModalFocusTrap } from "@/components/ui/use-modal-focus-trap";
import { OverlayPortal } from "@/components/ui/overlay-portal";
import { CloseButton } from "@/components/ui/close-button";
import { useClosingTransition } from "@/components/ui/use-presence";

/**
 * Panneau ancré à droite, sur toute la hauteur (lot 2 de la refonte, A04,
 * A10 et A11 — docs/refonte-2026-12/DESIGN.md).
 *
 * Sur ordinateur et tablette, la page reste visible à gauche sous un voile
 * léger : on garde le contexte (l'agenda) au lieu d'une bulle posée au
 * milieu de la grille. Sur téléphone, il prend tout l'écran.
 *
 * Mêmes garanties qu'une fenêtre (Modal) : piège de focus, Échap, retour du
 * focus à ce qui l'a ouvert, page derrière immobile.
 */
export function SidePanel({ title, meta, onClose, footer, children, width = 440 }: {
  title: ReactNode;
  /** Ligne discrète sous le titre (nombre, statut). */
  meta?: ReactNode;
  onClose: () => void;
  /** Barre d'actions fixe en bas du panneau. */
  footer?: ReactNode;
  children: ReactNode;
  /** Largeur sur écran large, en pixels. */
  width?: number;
}) {
  const { closing, close } = useClosingTransition(onClose);
  const panelRef = useModalFocusTrap<HTMLElement>(close);
  const titleId = useId();

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);

  return (
    <OverlayPortal>
      <div
        data-closing={closing || undefined}
        className="anim-veil fixed inset-0 z-[70] flex justify-end bg-animeo-deep/30"
        role="presentation"
        onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}
      >
        <section
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          style={{ ["--side-panel-width" as string]: `${width}px` }}
          className="anim-panel flex h-[100dvh] w-full flex-col bg-animeo-surface shadow-[-16px_0_40px_rgb(var(--theme-shadow-rgb)/0.18)] outline-none sm:w-[var(--side-panel-width)] sm:border-l sm:border-animeo-border"
        >
          <header className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-animeo-border-soft py-3 pl-5 pr-3">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="truncate text-lg font-semibold text-animeo-dark">{title}</h2>
              {meta ? <div className="truncate text-sm text-animeo-muted">{meta}</div> : null}
            </div>
            <CloseButton onClick={close} />
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          {footer ? <footer className="shrink-0 border-t border-animeo-border-soft bg-animeo-surface px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</footer> : null}
        </section>
      </div>
    </OverlayPortal>
  );
}
