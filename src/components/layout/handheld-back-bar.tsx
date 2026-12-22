import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { HandheldPageBar, pageBarButtonClassName } from "@/components/layout/handheld-page-bar";

/** Barre d'une page ouverte depuis une autre : retour à gauche, titre, actions à droite. */
export function HandheldBackBar({ title, href, backLabel, backClassName = "", children }: {
  title: string;
  href: string;
  /** « Retour à la liste des clients ». */
  backLabel: string;
  /** Pour l'effacer quand la page de départ est affichée à côté (tablette). */
  backClassName?: string;
  children?: ReactNode;
}) {
  return (
    <HandheldPageBar>
      <Link href={href} aria-label={backLabel} className={`${pageBarButtonClassName} ${backClassName}`}>
        <ArrowLeft aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={1.75} />
      </Link>
      <h1 className="min-w-0 flex-1 truncate px-1 text-xl font-semibold tracking-tight text-animeo-dark">{title}</h1>
      {children}
    </HandheldPageBar>
  );
}
