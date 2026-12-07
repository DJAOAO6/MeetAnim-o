import { redirect } from "next/navigation";

/**
 * Ancienne adresse d'un document du Studio, retiré : voir ../page.tsx.
 * Le fichier garde le nom `[id]` de l'ancienne page : l'hébergeur conserve
 * les fichiers supprimés du dépôt (docs/DEPLOIEMENT.md), et c'est en la
 * remplaçant qu'on retire vraiment l'éditeur de la production.
 */
export default function RetiredDocumentPage(): never {
  redirect("/dashboard");
}
