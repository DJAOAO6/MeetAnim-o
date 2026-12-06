import type { Metadata } from "next";
import { KeptDocuments } from "@/components/clients/kept-documents";
import { getKeptDocuments } from "@/lib/clients";

export const metadata: Metadata = { title: "Documents conservés" };

/** Les documents joints des clients supprimés, gardés pour la comptabilité. */
export default async function KeptDocumentsPage() {
  return <KeptDocuments documents={await getKeptDocuments()} />;
}
