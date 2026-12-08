import { permanentRedirect } from "next/navigation";

/** Ancienne adresse : « Administration » est dans Paramètres depuis décembre 2026. */
export default function LegacyPage() {
  permanentRedirect("/dashboard/parametres/administration");
}
