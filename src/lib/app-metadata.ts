import type { Metadata } from "next";

/**
 * L'application à poser sur l'écran d'accueil (étude du 2026-12-22).
 *
 * Posé sur la connexion et l'espace professionnel seulement, jamais à la
 * racine (`app/manifest.ts` vaudrait pour tout le site) : un client qui ajoute
 * la page de réservation à son écran d'accueil arriverait sur la connexion.
 */
export const appMetadata: Metadata = {
  manifest: "/application.webmanifest",
  appleWebApp: { capable: true, title: "1002 Pattes", statusBarStyle: "default" },
};
