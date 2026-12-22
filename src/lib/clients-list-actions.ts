"use server";

import { getClientsListData } from "@/lib/clients-list-data";

/** La liste des clients de l'espace en cours, pour la colonne de la tablette. */
export async function loadClientsListAction() {
  return getClientsListData();
}
