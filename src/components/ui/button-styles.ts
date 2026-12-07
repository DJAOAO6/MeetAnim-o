/**
 * Styles des boutons, sans "use client" : les composants serveur (page
 * introuvable, plateforme) peuvent les importer. Importés depuis un module
 * client, ils deviendraient des références client, inutilisables côté serveur.
 */

/**
 * Les modèles de bouton du produit (PLAN-BOUTONS, règle 1.1) :
 *
 * - `primary` : l'action principale, une seule par écran ou par carte ;
 * - `secondary` : toutes les autres actions ;
 * - `danger` : supprimer, refuser, retirer — dans la page ;
 * - `dangerSolid` : le même geste, confirmé — réservé aux fenêtres de
 *   confirmation ;
 * - `ghost` : dépréciée. Un bouton d'action a toujours une forme visible
 *   (règle 1.2) : à remplacer par `secondary` au fil des migrations.
 */
export type ButtonVariant = "primary" | "secondary" | "danger" | "dangerSolid" | "ghost";
export type ButtonSize = "md" | "sm";


// `secondary` sur la surface du thème, jamais `bg-white` : la règle qui
// repeint les fonds blancs du tableau de bord l'emportait sur le survol.
// `dangerSolid` : le rouge plein du thème (animeo-error), le même en clair
// et en sombre, sous du texte blanc — 5,1:1 au moins dans les deux palettes.
export const buttonVariantClassName: Record<ButtonVariant, string> = {
  primary: "bg-animeo text-white hover:bg-animeo-hover",
  secondary: "border border-animeo-border-strong bg-animeo-surface text-animeo-dark hover:bg-animeo-soft",
  danger: "bg-animeo-danger-soft text-animeo-danger hover:bg-animeo-danger-border",
  dangerSolid: "bg-animeo-error text-white hover:brightness-90",
  ghost: "bg-transparent text-animeo-muted hover:bg-animeo-bg hover:text-animeo-dark",
};

// min-h-11 = 44 px : cible tactile confortable (WCAG 2.2 AAA « Target Size »,
// et recommandation d'Apple comme de Google). La taille "sm" descend à 36 px
// et n'est destinée qu'aux barres d'outils denses de l'éditeur de documents,
// jamais à une action principale.
export const buttonSizeClassName: Record<ButtonSize, string> = {
  md: "min-h-11 px-4 py-2 text-sm",
  sm: "min-h-9 px-3.5 py-2 text-xs",
};

/** Ce que tout bouton partage : forme, transition, retour à l'appui, état désactivé. */
export const buttonBaseClassName = "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition enabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60";
