import type { Metadata } from "next";
import { ClientsEmptyDetail } from "@/components/clients/clients-split";

export const metadata: Metadata = { title: "Clients et animaux" };

/** La liste elle-même est dans `@liste` ; ici, la place de la fiche sur tablette. */
export default function ClientsPage() {
  return <ClientsEmptyDetail />;
}
