import "server-only";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { getClients, getDuplicatePairs, getInactiveClientIds, getKeptDocumentCount } from "@/lib/clients";

/** Ce que montre la liste des clients : la page, et la colonne de la tablette. */
export async function getClientsListData() {
  const user = await requireUser();
  // Doublons à vérifier : seulement pour qui peut fusionner (même droit que supprimer).
  const duplicates = hasPermission(user, "DELETE_CLIENTS") ? getDuplicatePairs() : Promise.resolve([]);
  const [clients, inactiveIds, keptDocumentCount, duplicatePairs] = await Promise.all([getClients(), getInactiveClientIds(), getKeptDocumentCount(), duplicates]);
  return { clients, inactiveIds, keptDocumentCount, duplicateKeys: duplicatePairs.map((pair) => pair.key) };
}
