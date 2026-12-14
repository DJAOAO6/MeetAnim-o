type TooltipSide = "top" | "bottom" | "left" | "right";
type TooltipAlign = "center" | "start" | "end";

/** À poser sur l'élément qui porte l'infobulle : il la situe et la déclenche. */
export const tooltipHostClassName = "group/tooltip relative";

/**
 * Apparence de toutes les infobulles de l'application (chantier L2,
 * décembre 2026) : claire, comme les menus qui s'ouvrent — surface du thème,
 * fine bordure, --shadow-menu. En thème clair, ce sont la bordure et l'ombre
 * qui la détachent du fond. Seule l'apparence est ici : chaque bulle garde sa
 * position et ses règles d'apparition.
 */
export const tooltipBubbleClassName = "rounded-lg border border-animeo-border bg-animeo-surface px-2.5 py-1.5 text-xs font-semibold normal-case tracking-normal text-animeo-dark no-underline shadow-menu outline-none";

const sideClassName: Record<TooltipSide, string> = {
  top: "bottom-[calc(100%+0.375rem)]",
  bottom: "top-[calc(100%+0.375rem)]",
  left: "right-[calc(100%+0.5rem)] top-1/2 -translate-y-1/2",
  right: "left-[calc(100%+0.5rem)] top-1/2 -translate-y-1/2",
};

// Au-dessus ou au-dessous : centrée, ou calée sur un bord quand le bouton
// touche celui de l'écran ou d'une fenêtre (une croix de fermeture).
const alignClassName: Record<TooltipAlign, string> = {
  center: "left-1/2 -translate-x-1/2",
  start: "left-0",
  end: "right-0",
};

/**
 * Infobulle d'un bouton à icône seule : son intitulé, visible au survol et
 * au focus clavier.
 *
 * Sans bibliothèque, et sans attribut `title` (double infobulle, délai du
 * système, rien au clavier). Elle se pose **dans** l'élément qui porte
 * `tooltipHostClassName`, lequel doit déjà avoir un nom accessible : l'infobulle
 * le répète pour l'œil, elle est donc masquée aux lecteurs d'écran.
 *
 * Absente du rendu tant qu'elle est masquée (`hidden`, pas une opacité à
 * zéro) : une bulle invisible qui dépasse du bord droit ferait défiler la
 * page de côté. Jamais sur écran tactile, où il n'y a pas de survol et où
 * elle resterait collée après l'appui.
 */
export function TooltipBubble({ label, side = "top", align = "center" }: { label: string; side?: TooltipSide; align?: TooltipAlign }) {
  const horizontal = side === "left" || side === "right";
  return (
    <span
      aria-hidden="true"
      data-tooltip=""
      className={`pointer-events-none absolute z-50 hidden whitespace-nowrap ${tooltipBubbleClassName} group-hover/tooltip:block group-focus-visible/tooltip:block [@media(hover:none)]:hidden! ${sideClassName[side]} ${horizontal ? "" : alignClassName[align]}`}
    >
      {label}
    </span>
  );
}
