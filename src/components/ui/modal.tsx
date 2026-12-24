"use client";

import { lockPageScroll } from "@/lib/scroll-lock";
import { useSheetDrag } from "@/components/ui/use-sheet-drag";
import { useClosingTransition } from "@/components/ui/use-presence";
import { useId, useLayoutEffect, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useModalFocusTrap } from "@/components/ui/use-modal-focus-trap";
import { OverlayPortal } from "@/components/ui/overlay-portal";
import { CloseButton } from "@/components/ui/close-button";

type ModalSize = "sm" | "md" | "lg" | "xl" | "2xl" | "manager";

type ModalProps = {
  title: string;
  description?: string;
  onClose: () => void;
  /** Largeur maximale sur écran large ; sans effet sur mobile, où la modale occupe toute la largeur. */
  size?: ModalSize;
  /**
   * Comportement sur petit écran. "sheet" (défaut) : feuille ancrée en bas,
   * atteignable au pouce. "fullscreen" : plein écran, pour les interfaces
   * denses (import, éditeur) qu'une feuille rendrait illisible.
   */
  mobile?: "sheet" | "fullscreen";
  /** Barre d'actions, collée en bas et toujours atteignable. */
  footer?: ReactNode;
  /**
   * Résumé de ce qui sera fait, à gauche de la barre d'actions (au-dessus
   * sur téléphone) : on le relit au moment de valider.
   */
  summary?: ReactNode;
  /**
   * Réglage qui change tout le contenu (Cabinet / Domicile dans
   * Disponibilités) : à côté du titre sur ordinateur, sous lui sur téléphone.
   */
  headerAction?: ReactNode;
  /**
   * Le contexte de la fenêtre en quelques mots, sous le titre : la date du
   * créneau, la personne concernée. Pas une explication (la description,
   * elle, n'est lue que par les lecteurs d'écran).
   */
  meta?: ReactNode;
  /**
   * Écran large : hauteur fixe, et le contenu gère lui-même son défilement
   * (liste + fiche qui défilent chacune de leur côté). Sans effet en dessous.
   */
  fill?: boolean;
  /**
   * Tablette : hauteur fixe. Pour une fenêtre dont le contenu change pendant
   * la saisie : sa barre d'actions ne bouge plus.
   */
  steady?: boolean;
  /**
   * Le contenu gère lui-même ses marges et son défilement (fenêtre de
   * gestion des rendez-vous : barre de filtres fixe, liste et fiche qui
   * défilent chacune de leur côté, à toutes les largeurs).
   */
  bare?: boolean;
  /** Sur téléphone, le bouton d'en-tête passe sous le titre (défaut) ou disparaît (repris ailleurs). */
  headerActionOnPhone?: "below" | "hidden";
  /**
   * Fenêtre-formulaire : le <form> est rendu par la fenêtre elle-même, autour
   * du contenu et de la barre d'actions. Un <form> posé autour de <Modal>
   * resterait dans la page quand la fenêtre, elle, passe par un portail —
   * son bouton « Enregistrer » ne soumettrait plus rien.
   */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  /**
   * Colonne à droite du contenu, dès que l'écran la contient sans rétrécir
   * le formulaire (1090 px) ; absente en dessous. La fenêtre s'élargit
   * d'autant, le contenu garde sa largeur.
   */
  aside?: ReactNode;
  children: ReactNode;
};

/**
 * Trois largeurs seulement (règle des fenêtres, validée par Loïc le
 * 2026-12-05) : petite pour une question, moyenne pour un formulaire, large
 * pour une liste à parcourir. Les anciens noms restent acceptés et tombent
 * sur la largeur de leur famille.
 */
const sizeClassName: Record<ModalSize, string> = {
  sm: "sm:max-w-[440px]",
  md: "sm:max-w-[720px]",
  lg: "sm:max-w-[720px]",
  xl: "sm:max-w-[960px]",
  "2xl": "sm:max-w-[960px]",
  // Exception validée (gestion des rendez-vous, 2026-12-16) : une liste à
  // colonnes et sa fiche côte à côte, presque tout l'écran.
  manager: "sm:max-w-[min(1344px,calc(100vw-32px))]",
};

/**
 * Coquille commune à toutes les fenêtres modales du produit. Elle existe
 * pour une raison précise : les 24 modales écrites à la main affichaient sur
 * téléphone une boîte centrée pensée pour un écran large — actions en bas
 * hors de portée du pouce, contenu comprimé, parfois tronqué.
 *
 * Sur écran large, la modale reste centrée. Sur tablette, elle est accrochée
 * en haut : centrée, elle remontait et redescendait à chaque champ qui
 * apparaissait. Sur téléphone elle devient une
 * feuille ancrée en bas (ou plein écran pour les interfaces denses), avec
 * un en-tête et une barre d'actions fixes, et seul le contenu qui défile :
 * le bouton principal reste toujours visible, même clavier ouvert.
 *
 * Fournit aussi ce que chaque modale réimplémentait : piège de focus,
 * fermeture par Échap, blocage du défilement de la page derrière, liaison
 * aria du titre et de la description.
 */
export function Modal({ title, description, onClose, size = "md", mobile, footer, summary, headerAction, meta, fill = false, steady = false, bare = false, headerActionOnPhone = "below", onSubmit, aside, children }: ModalProps) {
  // Croix, Échap et clic sur le fond : la fenêtre s'efface avant de partir.
  const { closing, close } = useClosingTransition(onClose);
  const dialogRef = useModalFocusTrap<HTMLElement>(close);
  const titleId = useId();
  const descriptionId = useId();

  // La page derrière ne doit pas défiler quand on fait défiler la modale :
  // sur iOS en particulier, le doigt entraîne sinon le document entier et on
  // perd sa place dans la liste au moment de fermer.
  // Avant la première image (useLayoutEffect) : sinon la fenêtre se centrait
  // une fois avec la barre de défilement, puis sautait de quelques pixels.
  useLayoutEffect(() => lockPageScroll(), []);

  // Sur téléphone, une fenêtre prend tout l'écran ; seules les petites
  // (une question, une décision) restent une feuille posée en bas.
  const isSheet = (mobile ?? (size === "sm" ? "sheet" : "fullscreen")) === "sheet";
  const drag = useSheetDrag(dialogRef, close);

  return (
    <OverlayPortal>
      <div
        data-closing={closing || undefined}
        className={`anim-veil fixed inset-0 z-[70] flex bg-animeo-veil/60 ${isSheet ? "items-end sm:items-center" : `items-stretch sm:items-center ${size === "manager" ? "" : "handheld:sm:items-start! handheld:sm:pt-[5dvh]!"}`} justify-center sm:p-4`}
        role="presentation"
        onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}
      >
        <section
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
          className={`${isSheet ? "anim-sheet" : "anim-dialog"} flex w-full flex-col ${bare ? "overflow-clip" : "overflow-hidden"} bg-animeo-surface shadow-[0_24px_70px_rgb(var(--theme-shadow-rgb)/0.3)] outline-none ${sizeClassName[size]} ${aside ? "min-[1090px]:max-w-[1050px]!" : ""} ${
            isSheet
              ? "max-h-[92dvh] rounded-t-[28px] sm:max-h-[90dvh] sm:rounded-xl"
              : size === "manager"
                // Hauteur fixe dès 640 px (gestion des rendez-vous) : sans
                // « h-auto », qui l'emportait et laissait la liste agrandir la fenêtre.
                ? "h-[100dvh] rounded-none sm:h-[min(836px,calc(100dvh-32px))] sm:rounded-xl"
                : `h-[100dvh] rounded-none sm:h-auto sm:max-h-[90dvh] sm:rounded-xl ${steady ? "handheld:sm:h-[90dvh]!" : ""}`
          } ${fill && size !== "manager" ? "lg:h-[90dvh]" : ""}`}
        >
          {/* Poignée : on la touche ou on la tire vers le bas pour fermer. Un
              geste en plus, jamais le seul : la croix, le voile, Échap et le
              retour du téléphone ferment aussi. */}
          {isSheet ? (
            <div aria-hidden="true" data-sheet-handle {...drag} className="-mb-4 flex h-11 shrink-0 touch-none justify-center pt-2.5 sm:hidden">
              <span className="h-1.5 w-11 rounded-full bg-animeo-border" />
            </div>
          ) : null}

          {/* En-tête : le titre et la croix, rien d'autre. La description reste
              lue par les lecteurs d'écran (aria-describedby), sans encombrer. */}
          <header className={`flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2 pl-5 pr-3 sm:min-h-16 sm:pl-6 sm:pr-4 ${bare ? "" : "border-b border-animeo-border-soft"}`}>
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="truncate text-lg font-semibold text-animeo-dark">{title}</h2>
              {meta ? <p className="truncate text-sm text-animeo-muted">{meta}</p> : null}
            </div>
            {headerAction ? <div className={headerActionOnPhone === "hidden" ? "max-sm:hidden" : "max-sm:order-last max-sm:basis-full max-sm:pb-1 max-sm:pr-2"}>{headerAction}</div> : null}
            {description ? <p id={descriptionId} className="sr-only">{description}</p> : null}
            <CloseButton onClick={close} />
          </header>

          <ModalBody onSubmit={onSubmit}>
            {bare
              // overflow-clip : un focus rendu après une confirmation ne peut pas
              // faire défiler la fenêtre elle-même (overflow-hidden le permet).
              ? <div className="min-h-0 flex-1 overflow-clip">{children}</div>
              : aside
                ? (
                  <div className="flex min-h-0 flex-1">
                    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">{children}</div>
                    <div className="hidden w-[330px] shrink-0 overflow-y-auto overscroll-contain border-l border-animeo-border-soft bg-animeo-surface-alt p-5 min-[1090px]:block">{aside}</div>
                  </div>
                )
                : <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6 ${fill ? "lg:overflow-hidden" : ""}`}>{children}</div>}

            {footer ? (
              // pb calculé : sur les téléphones à barre gestuelle, la dernière
              // rangée d'actions tombe sinon sous la zone tactile du système.
              // Plein écran sur téléphone : la croix vaut « Annuler », le bouton
              // marqué data-cancel s'efface et l'action principale reste seule.
              <footer
                className={`flex shrink-0 flex-col gap-3 border-t border-animeo-border-soft bg-animeo-surface-alt px-5 py-3.5 sm:flex-row sm:items-center sm:px-6 ${isSheet ? "" : "max-sm:[&_[data-cancel]]:hidden"}`}
                style={{ paddingBottom: "max(0.875rem, env(safe-area-inset-bottom))" }}
              >
                {summary ? <div className="min-w-0 sm:flex-1">{summary}</div> : null}
                <div className={`flex flex-col-reverse gap-2 sm:flex-row sm:justify-end ${summary ? "" : "sm:flex-1"}`}>{footer}</div>
              </footer>
            ) : null}
          </ModalBody>
        </section>
      </div>
    </OverlayPortal>
  );
}

/**
 * Une partie d'une fenêtre : un titre et son contenu, séparée de la suivante
 * par un trait fin. Pas de carte dans la fenêtre, pas de pastille numérotée.
 */
export function ModalSection({ id, title, action, children, className = "" }: { /** Repère, pour y amener depuis ailleurs dans la fenêtre. */ id?: string; title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  // Pas de nom accessible sur la section : son titre suffit à s'y repérer,
  // et le champ qui porte le même mot (« Prestation ») reste le seul à le porter.
  return (
    <section id={id} className={`border-b border-animeo-border-soft py-5 first:pt-0 last:border-b-0 last:pb-0 ${className}`}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-animeo-dark">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Contenu et barre d'actions, dans un <form> si la fenêtre en est un. */
function ModalBody({ onSubmit, children }: { onSubmit?: (event: FormEvent<HTMLFormElement>) => void; children: ReactNode }) {
  if (!onSubmit) return <>{children}</>;
  return <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">{children}</form>;
}

/**
 * « Plus d’options » : le facultatif, replié (règle des fenêtres). Le
 * résumé dit ce qu'on y trouve, sans avoir à l'ouvrir.
 */
export function ModalMoreOptions({ id, hint, defaultOpen = false, children }: { id: string; hint?: string; /** Ouvert d'emblée : quand il contient déjà quelque chose. */ defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="pt-1">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls={id}
        className="flex min-h-14 w-full items-center gap-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-animeo-dark">Plus d’options</span>
          {hint ? <span className="block text-sm text-animeo-muted">{hint}</span> : null}
        </span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-animeo-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <div id={id} className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className={`overflow-hidden ${open ? "visible" : "invisible"}`}>
          <div className="grid gap-4 pb-1 pt-3">{children}</div>
        </div>
      </div>
    </section>
  );
}

/**
 * Rangée d'onglets d'une fenêtre : collée sous l'en-tête, elle reste en
 * place quand le contenu défile.
 */
export function ModalTabsBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky -top-5 z-10 -mx-5 -mt-5 mb-1 border-b border-animeo-border-soft bg-animeo-surface px-5 sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6">
      {children}
    </div>
  );
}
