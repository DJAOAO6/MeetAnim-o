import { createElement, type ReactNode } from "react";
import {
  ArchiveRestore, Archive, ArrowLeft, Ban, CalendarClock, Check, CircleCheck, Copy, CopyPlus, Download, Globe,
  LockOpen, LogOut, Mail, MoveRight, Navigation, Pencil, Phone, Plus, PowerOff, Printer, RefreshCw, RotateCcw, Search, Send,
  SlidersHorizontal, Trash2, Upload, X, type LucideIcon,
} from "lucide-react";

/**
 * Même action, même icône, partout dans le logiciel (décembre 2026, retour de
 * Loïc : « je préfère voir des icônes sur les boutons »).
 *
 * Le bouton commun (`Button`) cherche ici l'icône de son libellé quand on ne
 * lui en donne pas : « Enregistrer… » prend la coche, « Supprimer… » la
 * corbeille, partout. Un bouton qui veut une autre icône la passe en `icon` ;
 * un bouton qui n'en veut aucune passe `icon={null}`.
 *
 * Seul le premier mot compte. « Annuler » seul (fermer sans rien faire) n'a
 * pas d'icône ; « Annuler le rendez-vous », geste destructeur, prend la croix.
 */
const RULES: Array<[RegExp, LucideIcon]> = [
  [/^(enregistrer|sauvegarder)(?!\p{L})/u, Check],
  [/^(valider|accepter|confirmer|garder)(?!\p{L})/u, Check],
  [/^(terminer|marquer comme terminé)(?!\p{L})/u, CircleCheck],
  [/^(supprimer|effacer|tout effacer)(?!\p{L})/u, Trash2],
  [/^(retirer|refuser|désactiver le lien)(?!\p{L})/u, X],
  [/^annuler\s\S/u, X],
  [/^(modifier|changer|renommer|régler)(?!\p{L})/u, Pencil],
  [/^(ajouter|nouveau|nouvelle|créer)(?!\p{L})/u, Plus],
  [/^(dupliquer)(?!\p{L})/u, CopyPlus],
  [/^(copier)(?!\p{L})/u, Copy],
  [/^(relancer|envoyer|renvoyer|inviter)(?!\p{L})/u, Send],
  [/^(décaler|déplacer|proposer un autre horaire)(?!\p{L})/u, MoveRight],
  [/^(programmer|planifier)(?!\p{L})/u, CalendarClock],
  [/^(importer)(?!\p{L})/u, Upload],
  [/^(exporter|télécharger)(?!\p{L})/u, Download],
  [/^(imprimer)(?!\p{L})/u, Printer],
  [/^(publier)(?!\p{L})/u, Globe],
  [/^(réessayer|régénérer|actualiser)(?!\p{L})/u, RefreshCw],
  [/^(réinitialiser|tout remettre|revenir aux|reprendre ses)(?!\p{L})/u, RotateCcw],
  [/^(déconnecter|se déconnecter)(?!\p{L})/u, LogOut],
  [/^(désactiver|suspendre)(?!\p{L})/u, PowerOff],
  [/^(bloquer)(?!\p{L})/u, Ban],
  [/^(débloquer)(?!\p{L})/u, LockOpen],
  [/^(archiver)(?!\p{L})/u, Archive],
  [/^(restaurer|désarchiver)(?!\p{L})/u, ArchiveRestore],
  [/^(retour|précédent)(?!\p{L})/u, ArrowLeft],
  [/^(rechercher)(?!\p{L})/u, Search],
  [/^(filtrer|filtres)(?!\p{L})/u, SlidersHorizontal],
  [/^(itinéraire|y aller)(?!\p{L})/u, Navigation],
  [/^(appeler)(?!\p{L})/u, Phone],
  [/^(écrire)(?!\p{L})/u, Mail],
];

export function actionIconFor(label: string): LucideIcon | null {
  const text = label.trim().toLowerCase().replace(/’/g, "'");
  for (const [pattern, icon] of RULES) if (pattern.test(text)) return icon;
  return null;
}

/** L'icône prête à poser dans un bouton, ou rien si le libellé n'en appelle pas. */
export function actionIconElement(label: string): ReactNode {
  const glyph = actionIconFor(label);
  return glyph ? createElement(glyph, { "aria-hidden": true, className: "h-4 w-4 shrink-0", strokeWidth: 1.75 }) : null;
}
