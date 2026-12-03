import { redirect } from "next/navigation";

/**
 * Les prestations se règlent dans Paramètres › Prestations depuis la refonte
 * de décembre 2026 (docs/refonte-2026-12/03-ORGANISATION.md). L'adresse
 * reste valable pour les favoris et les liens déjà envoyés.
 */
export default function PrestationsPage() {
  redirect("/dashboard/parametres?tab=services");
}
