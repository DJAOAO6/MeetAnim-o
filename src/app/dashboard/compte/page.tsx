import { permanentRedirect } from "next/navigation";

/** Ancienne adresse : « Mon compte » est dans Paramètres depuis décembre 2026. */
export default function LegacyPage() {
  permanentRedirect("/dashboard/parametres/compte");
}
