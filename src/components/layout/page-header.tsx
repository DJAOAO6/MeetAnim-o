import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  /** Facultative : l'agenda s'en passe, la grille vient tout de suite. */
  description?: string;
  action?: ReactNode;
  /**
   * Commandes de la page sur la ligne du titre (refonte Clients / Relances /
   * Carte, décembre 2026) : recherche, filtres, action principale. À droite
   * du titre dès que la largeur le permet (lg), en dessous sinon. Exclusif
   * avec `action`.
   */
  toolbar?: ReactNode;
  /** Largeur à partir de laquelle la barre rejoint la ligne du titre (xl quand elle porte beaucoup de commandes). */
  toolbarFrom?: "lg" | "xl";
  /**
   * Téléphone : en-tête lu par les lecteurs d'écran mais pas affiché, quand
   * la page porte déjà son propre titre visible (l'agenda : la date du jour).
   */
  hiddenOnMobile?: boolean;
};

export function PageHeader({ title, description, action, toolbar, toolbarFrom = "lg", hiddenOnMobile = false }: PageHeaderProps) {
  if (toolbar) {
    return (
      <header className={`mb-5 flex flex-col gap-4 ${toolbarFrom === "xl" ? "xl:flex-row xl:items-center xl:justify-between xl:gap-6" : "lg:flex-row lg:items-center lg:justify-between lg:gap-6"} ${hiddenOnMobile ? "max-sm:sr-only" : ""}`}>
        <div className="min-w-0 shrink-0">
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-animeo-dark">{title}</h1>
          {description ? <p className="mt-1 hidden text-sm text-animeo-muted sm:block">{description}</p> : null}
        </div>
        <div className={`flex min-w-0 flex-wrap items-center gap-2 ${toolbarFrom === "xl" ? "xl:flex-1 xl:flex-nowrap xl:justify-end" : "lg:flex-1 lg:flex-nowrap lg:justify-end"}`}>{toolbar}</div>
      </header>
    );
  }

  return (
    <header className={`mb-6 sm:mb-8 ${hiddenOnMobile ? "max-sm:sr-only" : ""}`}>
      <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
        {/* Refonte de décembre 2026 : plus de surtitre « Espace
            professionnel » — on sait où l'on est. La description, utile à la
            découverte, cède sa place au contenu sur téléphone. */}
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-animeo-dark">
            {title}
          </h1>
          {description ? (
            <p className="mt-1.5 hidden max-w-2xl text-sm text-animeo-muted sm:block sm:text-base">
              {description}
            </p>
          ) : null}
        </div>
      </div>
      {/* Actions propres à la page (ex. "Nouveau client") sur leur propre
          rangée, alignées à droite en dessous — jamais mélangées à
          la recherche et la cloche partagées ci-dessus, pour ne pas
          surcharger une même ligne de boutons hétérogènes. */}
      {/* Sur téléphone, ces actions s'étirent sur toute la largeur et se
          rangent verticalement : alignées à droite, elles formaient un
          escalier de boutons de largeurs différentes, chacun plus court que
          son libellé ne le mérite. [&>*]:w-full cible les enfants sans
          imposer de classe à chaque page appelante. */}
      {action ? (
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
          {action}
        </div>
      ) : null}
    </header>
  );
}
