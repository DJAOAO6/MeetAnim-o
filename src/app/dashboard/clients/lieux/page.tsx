import { redirect } from "next/navigation";

/**
 * Page « Lieux des animaux » retirée le 2026-12-06. Le fichier reste parce
 * que l'hébergeur garde les fichiers supprimés du dépôt (docs/DEPLOIEMENT.md) :
 * l'ancienne version, qui importait des modules disparus, ferait échouer la
 * construction. L'adresse est déjà redirigée par next.config.ts.
 */
export default function RemovedPlacesPage() {
  redirect("/dashboard/clients");
}
