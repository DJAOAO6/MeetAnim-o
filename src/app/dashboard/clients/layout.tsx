import type { ReactNode } from "react";
import { ClientsSplit } from "@/components/clients/clients-split";

/**
 * Sur tablette, au doigt, la liste reste à gauche de la fiche (chantier
 * téléphone et tablette, lot 3) : elle vit dans son propre emplacement
 * (`@liste`), et garde sa recherche et son défilement d'une fiche à l'autre.
 * Ailleurs, la liste et la fiche restent deux pages.
 */
export default function ClientsLayout({ children, liste }: { children: ReactNode; liste: ReactNode }) {
  return <ClientsSplit list={liste}>{children}</ClientsSplit>;
}
