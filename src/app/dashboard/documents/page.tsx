import { redirect } from "next/navigation";

/**
 * Documents et Studio sont retirés du logiciel (décision de Loïc, 7 décembre
 * 2026) ; une autre fonctionnalité les remplacera. Une ancienne adresse
 * enregistrée ramène à l'accueil plutôt qu'à une page introuvable. Les
 * données restent en base.
 */
export default function RetiredDocumentsPage(): never {
  redirect("/dashboard");
}
