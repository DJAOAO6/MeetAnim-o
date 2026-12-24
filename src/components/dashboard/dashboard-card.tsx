"use client";

import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Icon, type IconName } from "@/components/ui/icon";

/**
 * Coquille commune à tous les blocs du tableau de bord.
 *
 * Elle existe pour une seule raison, mais qui est la bonne : avant, chaque
 * bloc décidait seul de son padding, de la taille de son icône, de la
 * hauteur de son en-tête et de sa marge basse. Deux cartes voisines ne
 * tombaient donc jamais au même endroit, et c'est ce qui donnait au tableau
 * de bord son air assemblé bloc par bloc.
 *
 * `h-full` + colonne flex : les cartes d'une même rangée de la grille
 * s'étirent à la hauteur de la plus haute, et leur pied (bouton « Voir
 * tout… ») se retrouve aligné d'une carte à l'autre grâce à `footer`, qui est
 * poussé en bas.
 *
 * Bordure et ombre des surfaces flottantes (layout L1) ; le rayon reste celui
 * que la personne a choisi dans ses préférences (--theme-card-radius).
 */
export function DashboardCard({ children, footer, className = "", ...header }: DashboardCardHeaderProps & {
  children?: ReactNode;
  /** Collé en bas de la carte : les pieds d'une même rangée s'alignent. */
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={`flex h-full flex-col border-floating-border! p-[var(--dashboard-card-padding)] shadow-floating ${className}`}>
      {header.title ? <DashboardCardHeader {...header} /> : null}
      {children}
      {footer ? <div className="mt-auto pt-[var(--dashboard-card-gap)] handheld:has-[>[data-mouse-only]]:hidden">{footer}</div> : null}
    </Card>
  );
}

type DashboardCardHeaderProps = {
  title?: string;
  /** Petite ligne au-dessus du titre (« Prochaine tournée »). */
  eyebrow?: string;
  subtitle?: string;
  icon?: IconName;
  /** Teinte de la pastille d'icône, pour les blocs qui appellent à agir. */
  tone?: "neutral" | "warning";
  /** Nombre d'éléments, écrit à la suite du titre (« Demandes en attente · 2 »). */
  count?: { value: number; label: string };
  /** Bouton ou sélecteur aligné à droite du titre. */
  action?: ReactNode;
};

/**
 * Titre de bloc. Refonte de décembre 2026 : plus de pastille d'icône ni de
 * surtitre en capitales — répétés sur dix cartes, ils faisaient le décor
 * « gabarit » relevé au diagnostic (G2) sans rien apprendre. Le titre seul
 * suffit ; `icon` et `tone` restent acceptés pour ne pas toucher aux appels.
 */
export function DashboardCardHeader({ title, eyebrow, subtitle, icon, tone = "neutral", count, action }: DashboardCardHeaderProps) {
  return (
    <div className="mb-[var(--dashboard-card-gap)] flex flex-wrap items-center justify-between gap-3">
      {/* L'icône du bloc revient (retour de Loïc, décembre 2026) : petite,
          dans un carré doux, elle situe la carte avant qu'on lise son titre. */}
      {icon ? (
        <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${tone === "warning" ? "bg-animeo-warning-soft text-animeo-warning" : "bg-animeo-soft text-animeo"}`}>
          <Icon name={icon} className="h-4 w-4" />
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        {eyebrow ? <p className="text-xs text-animeo-muted">{eyebrow}</p> : null}
        {/* Deux lignes plutôt qu'une troncature : un titre coupé à
            « Ouvert aujo… » ne dit plus rien, alors qu'un titre sur deux
            lignes reste lisible et garde une hauteur bornée. */}
        {title ? (
          <h2 className="line-clamp-2 text-[15px] font-semibold text-animeo-dark">
            {title}
            {/* Version sobre : le nombre se lit à la suite du titre, en gris,
                plutôt que dans une pastille de couleur. */}
            {count ? <span className="font-normal text-animeo-muted"><span aria-hidden="true"> · </span><span className="sr-only">, {count.label} : </span>{count.value}</span> : null}
          </h2>
        ) : null}
        {subtitle ? <p className="mt-0.5 truncate text-xs text-animeo-muted">{subtitle}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/**
 * Petit bouton d'en-tête de bloc (« Ouvrir l'agenda »). Un bouton bordé
 * plutôt qu'un lien texte : retour de Loïc sur la version sobre, un lien seul
 * se repère mal (décembre 2026). 44 px au doigt, 36 px à la souris.
 */
export const dashboardHeaderButtonClassName = "handheld:min-h-11 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm font-medium text-animeo-dark transition hover:bg-animeo-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-animeo-dark lg:min-h-9";

/**
 * Absence de données. Volontairement court : une journée sans rendez-vous est
 * une bonne nouvelle, pas un incident, et elle ne mérite pas trois cents
 * pixels de vide au milieu du tableau de bord. Le message dit ce qu'il en est
 * et propose l'action qui suit.
 */
export function DashboardEmptyState({ icon = "calendar", title, message, action }: {
  icon?: IconName;
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  // Version sobre : plus de cadre gris dans la carte, ni de pastille autour
  // de l'icône — une carte dans la carte, pour dire qu'il n'y a rien.
  return (
    <div className="flex flex-col items-center justify-center gap-1 px-4 py-6 text-center">
      <Icon name={icon} aria-hidden="true" className="h-5 w-5 text-animeo-muted" />
      <p className="mt-2 text-sm font-semibold text-animeo-dark">{title}</p>
      {message ? <p className="max-w-sm text-xs text-animeo-muted">{message}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

/**
 * Pied de carte menant à la page complète. Même forme partout : c'est ce qui
 * fait qu'on le reconnaît sans le lire.
 */
export function dashboardFooterLinkClassName(tone: "neutral" | "warning" = "neutral") {
  // `tone` est gardé pour les appels existants ; la version sobre n'a plus
  // qu'un bouton secondaire, bordé, au pied des cartes — plus de fond jaune.
  void tone;
  return "flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-animeo-border-strong bg-animeo-surface px-4 text-sm text-animeo-dark transition hover:bg-animeo-soft lg:min-h-10";
}
