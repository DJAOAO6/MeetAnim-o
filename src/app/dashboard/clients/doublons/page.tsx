import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DuplicatePairs } from "@/components/clients/duplicate-pairs";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { getDuplicatePairs } from "@/lib/clients";

export const metadata: Metadata = { title: "Doublons à vérifier" };

/**
 * Fiches qui semblent être le même client (chantier 6), à fusionner ou à
 * écarter. Même droit que la suppression : fusionner retire une fiche.
 */
export default async function DuplicatesPage() {
  const user = await requireUser();
  if (!hasPermission(user, "DELETE_CLIENTS")) redirect("/dashboard/clients");
  return <DuplicatePairs pairs={await getDuplicatePairs()} />;
}
