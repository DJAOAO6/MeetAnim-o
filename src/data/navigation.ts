import type { NavigationAssetKey } from "@/data/dashboard-theme";
import type { PermissionKey } from "@/lib/auth/permissions";
import type { ModuleKey } from "@/lib/modules";

/**
 * Plan de navigation de l'espace professionnel (refonte de décembre 2026,
 * docs/refonte-2026-12/03-ORGANISATION.md) : chaque page à un seul endroit,
 * sous un seul nom.
 *
 * Accueil et Agenda sont en accès direct, hors catégorie : l'agenda est
 * l'écran le plus utilisé, il ne doit pas dépendre d'une catégorie ouverte.
 * Les Prestations ne sont plus ici : elles se règlent dans les Paramètres.
 *
 * `assetKey` fait le lien avec les icônes personnalisées du thème
 * (Paramètres › Apparence) : une image choisie par le cabinet remplace alors
 * l'icône livrée, sans rien changer ici.
 */
export type NavigationEntry = {
  label: string;
  /** Nom écrit sous l'icône dans la colonne étroite de la tablette (12 caractères au plus). */
  shortLabel?: string;
  href: string;
  /** Nom d'icône Lucide, résolu dans sidebar-navigation.tsx. */
  icon: NavigationIconName;
  assetKey: NavigationAssetKey;
  /** Réservé aux comptes qui voient les chiffres (permission VIEW_FINANCES). */
  requiresFinances?: boolean;
  /** Module dont la page dépend (src/lib/modules.ts) ; absent : socle. */
  module?: ModuleKey;
  /** Droit sans lequel la page se refuse : le lien ne s'affiche pas. */
  permission?: PermissionKey;
};

export type NavigationIconName =
  | "layoutDashboard"
  | "calendarDays"
  | "route"
  | "send"
  | "users"
  | "mapPinHouse"
  | "mapPinned"
  | "fileText"
  | "chartColumn";

export type GroupIconName = "usersRound" | "car" | "chartTrend";

export type NavigationGroup = {
  id: string;
  label: string;
  /** Icône de la catégorie, légèrement plus marquée que celles des pages. */
  icon: GroupIconName;
  items: NavigationEntry[];
};

export const dashboardEntry: NavigationEntry = {
  label: "Accueil",
  href: "/dashboard",
  icon: "layoutDashboard",
  assetKey: "dashboard",
};

export const agendaEntry: NavigationEntry = {
  label: "Agenda",
  href: "/dashboard/agenda",
  icon: "calendarDays",
  assetKey: "agenda",
};

/** Les entrées hors catégorie, dans l'ordre du menu. */
export const directEntries: NavigationEntry[] = [dashboardEntry, agendaEntry];

export const navigationGroups: NavigationGroup[] = [
  {
    id: "clientele",
    icon: "usersRound",
    label: "Clientèle",
    items: [
      { label: "Clients et animaux", shortLabel: "Clients", href: "/dashboard/clients", icon: "users", assetKey: "clients" },
      { label: "Relances", href: "/dashboard/rappels", icon: "send", assetKey: "reminders", module: "REMINDERS" },
    ],
  },
  {
    id: "tournees",
    icon: "car",
    label: "Déplacements",
    items: [
      { label: "Secteurs", href: "/dashboard/secteurs", icon: "route", assetKey: "tournees", module: "TOURS", permission: "MANAGE_PUBLIC_SETTINGS" },
      { label: "Carte des clients", shortLabel: "Carte", href: "/dashboard/carte", icon: "mapPinned", assetKey: "map", module: "TOURS" },
    ],
  },
  {
    id: "suivi",
    icon: "chartTrend",
    label: "Suivi",
    items: [
      { label: "Statistiques", href: "/dashboard/statistiques", icon: "chartColumn", assetKey: "stats", requiresFinances: true, module: "STATISTICS" },
    ],
  },
];

const allHrefs = [...directEntries, ...navigationGroups.flatMap((group) => group.items)].map((entry) => entry.href);

/**
 * Vrai pour la page affichée, et pour elle seule. Quand deux entrées
 * conviennent (l'une vit sous l'adresse de l'autre), la plus précise
 * l'emporte : un seul lien est marqué à la fois.
 */
export function isEntryActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard";
  if (pathname !== href && !pathname.startsWith(`${href}/`)) return false;
  return !allHrefs.some((other) => other.length > href.length && (pathname === other || pathname.startsWith(`${other}/`)));
}
