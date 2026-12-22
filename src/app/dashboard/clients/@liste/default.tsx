import { ClientsPaneOnDemand } from "@/components/clients/clients-split";
import { requireUser } from "@/lib/auth/dal";

/**
 * Fiche ouverte directement (lien, rechargement) : le serveur ne sait pas si
 * l'écran est une tablette. La liste n'est donc lue que si elle s'affiche
 * (RGPD-08 : pas d'annuaire envoyé pour rien). La marque change à chaque
 * rendu du serveur : la liste suit les modifications de la fiche.
 */
export default async function ClientsListOnDemand() {
  await requireUser();
  return <ClientsPaneOnDemand stamp={crypto.randomUUID()} />;
}
