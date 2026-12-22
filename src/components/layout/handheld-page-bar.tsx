import type { ReactNode } from "react";

/**
 * Barre unique d'une page, au doigt (chantier téléphone et tablette, lot 2) :
 * elle remplace le bandeau du logo et la barre du haut, que globals.css efface
 * dès qu'elle est là (`data-page-bar`). Une seule rangée au-dessus du contenu.
 */
export function HandheldPageBar({ children, className = "", ...props }: { children: ReactNode; className?: string; "aria-label"?: string }) {
  return (
    <header
      data-page-bar
      {...props}
      className={`sticky top-0 z-[34] -mx-4 hidden h-[var(--page-bar-h)] items-center gap-1 bg-animeo-bg px-3 pt-[env(safe-area-inset-top)] handheld:flex sm:-mx-2 sm:px-2 ${className}`}
    >
      {children}
    </header>
  );
}

/** Bouton rond de la barre : 44 px, sans cadre. */
export const pageBarButtonClassName = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-animeo-dark transition active:bg-animeo-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark";
