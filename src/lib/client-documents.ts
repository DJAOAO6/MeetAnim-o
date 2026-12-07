/**
 * Documents joints à la fiche d'un client (2026-12) : le compte rendu ou la
 * facture d'une séance, ou tout autre PDF ou image. Règles communes au
 * navigateur (vérification avant l'envoi) et au serveur (qui revérifie tout).
 */

import { hasPermission, type PermissionCheckable } from "@/lib/auth/permissions";

export const clientDocumentKinds = ["COMPTE_RENDU", "FACTURE", "AUTRE"] as const;
export type ClientDocumentKind = (typeof clientDocumentKinds)[number];

export const clientDocumentKindLabels: Record<ClientDocumentKind, string> = {
  COMPTE_RENDU: "Compte rendu",
  FACTURE: "Facture",
  AUTRE: "Autre document",
};

/**
 * Décision du 2026-12-07 : une facture ne se voit, ne se joint et ne se
 * modifie qu'avec le droit « Finances » (le titulaire de l'espace l'a
 * toujours). Les autres comptes ne savent même pas qu'il y en a.
 */
export function canHandleInvoices(user: PermissionCheckable): boolean {
  return hasPermission(user, "VIEW_FINANCES");
}

/** Filtre Prisma des documents qu'un compte peut voir. */
export function visibleDocumentsWhere(user: PermissionCheckable): { kind?: { not: "FACTURE" } } {
  return canHandleInvoices(user) ? {} : { kind: { not: "FACTURE" } };
}

export function isClientDocumentKind(value: unknown): value is ClientDocumentKind {
  return typeof value === "string" && (clientDocumentKinds as readonly string[]).includes(value);
}

/** 10 Mo : un compte rendu ou une facture en PDF pèse bien moins ; une photo de facture papier aussi. */
export const CLIENT_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Ce que le champ de fichier propose. Le serveur se fie au contenu, pas à l'extension. */
export const CLIENT_DOCUMENT_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

export type DetectedFile = { type: "PDF" | "IMAGE"; mimeType: string };

/**
 * Le vrai format d'un fichier, lu dans ses premiers octets : un fichier
 * renommé en .pdf n'en devient pas un. null pour tout ce qui n'est ni un
 * PDF, ni une image JPEG, PNG ou WebP.
 */
export function detectClientDocumentFile(bytes: Uint8Array): DetectedFile | null {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return { type: "PDF", mimeType: "application/pdf" }; // %PDF-
  if (starts(0xff, 0xd8, 0xff)) return { type: "IMAGE", mimeType: "image/jpeg" };
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { type: "IMAGE", mimeType: "image/png" };
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return { type: "IMAGE", mimeType: "image/webp" };
  return null;
}

/** Le nom proposé pour un fichier : son nom sans l'extension, ni les tirets bas. */
export function defaultDocumentName(fileName: string): string {
  const base = fileName.replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  return base.slice(0, 120) || "Document";
}

/** Nom de fichier sûr pour l'en-tête de téléchargement (le nom d'origine reste en UTF-8 à côté). */
export function asciiFileName(fileName: string): string {
  return fileName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "document";
}

/** « 240 Ko », « 1,2 Mo ». */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
}
