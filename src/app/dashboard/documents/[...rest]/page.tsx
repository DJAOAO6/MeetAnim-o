import { redirect } from "next/navigation";

/** Ancienne adresse d'un document du Studio, retiré : voir ../page.tsx. */
export default function RetiredDocumentPage(): never {
  redirect("/dashboard");
}
