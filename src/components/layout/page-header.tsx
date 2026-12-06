import type { ReactNode } from "react";
import { HeaderActions } from "@/components/layout/header-actions";

type PageHeaderProps = {
  title: string;
  /** Facultative : l'agenda s'en passe, la grille vient tout de suite. */
  description?: string;
  action?: ReactNode;
  /**
   * Téléphone : en-tête lu par les lecteurs d'écran mais pas affiché, quand
   * la page porte déjà son propre titre visible (l'agenda : la date du jour).
   */
  hiddenOnMobile?: boolean;
};

export function PageHeader({ title, description, action, hiddenOnMobile = false }: PageHeaderProps) {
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
        <HeaderActions />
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
