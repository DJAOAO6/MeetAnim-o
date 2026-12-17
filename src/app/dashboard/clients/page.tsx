import type { Metadata } from "next";
import { ClientsList } from "@/components/clients/clients-list";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { getClients, getDuplicatePairs, getInactiveClientIds, getKeptDocumentCount } from "@/lib/clients";

export const metadata: Metadata = { title: "Clients et animaux" };

type ClientsPageProps = {
  searchParams: Promise<{ q?: string; nouveau?: string }>;
};

export default async function ClientsPage({ searchParams }: ClientsPageProps) {
  const user = await requireUser();
  // Doublons à vérifier : seulement pour qui peut fusionner (même droit que supprimer).
  const duplicates = hasPermission(user, "DELETE_CLIENTS") ? getDuplicatePairs() : Promise.resolve([]);
  const [clients, inactiveIds, keptDocumentCount, duplicatePairs, { q, nouveau }] = await Promise.all([getClients(), getInactiveClientIds(), getKeptDocumentCount(), duplicates, searchParams]);
  // ?nouveau=1 : arrivée depuis « Ajouter un client » (carte vide).
  return <ClientsList clients={clients} inactiveIds={inactiveIds} initialQuery={q ?? ""} initialCreating={nouveau === "1"} keptDocumentCount={keptDocumentCount} duplicateKeys={duplicatePairs.map((pair) => pair.key)} />;
}
