import type { ComponentProps } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

type TextLinkProps = ComponentProps<typeof Link> & {
  /** Flèche après le texte, pour un lien qui mène à une autre section. */
  arrow?: boolean;
};

/**
 * Lien de navigation (PLAN-BOUTONS, règle 1.3) : ce qui **ouvre une autre
 * page**. Version sobre (décembre 2026) : dessiné comme un bouton secondaire,
 * bordé — retour de Loïc, un lien texte seul se repérait mal. Reste un lien
 * pour le navigateur et les lecteurs d'écran. 44 px au doigt, 36 à la souris.
 */
export function TextLink({ arrow = false, className = "", children, ...props }: TextLinkProps) {
  return (
    <Link {...props} className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-animeo-border-strong bg-animeo-surface px-3 text-sm font-medium text-animeo-dark no-underline transition-colors hover:bg-animeo-soft lg:min-h-9 ${className}`}>
      {children}
      {arrow ? <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" /> : null}
    </Link>
  );
}
