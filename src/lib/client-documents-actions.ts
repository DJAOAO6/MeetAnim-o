"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { logAudit } from "@/lib/audit";
import { currentDb } from "@/lib/organization";
import { clientDocumentSelect, mapClientDocument } from "@/lib/clients";
import { canHandleInvoices, isClientDocumentKind, visibleDocumentsWhere, type ClientDocumentKind } from "@/lib/client-documents";
import type { ClientDocument } from "@/data/clients";

/**
 * Modifier et retirer un document joint à une fiche client. L'ajout passe
 * par /api/clients/[id]/documents (le fichier dépasse la limite des actions).
 */

/** La fiche du client, ou la page des documents conservés quand il n'existe plus. */
function revalidateDocument(clientId: string | null) {
  revalidatePath(clientId ? `/dashboard/clients/${clientId}` : "/dashboard/clients/documents-conserves");
}

export type ClientDocumentResult = { ok: true; document: ClientDocument } | { ok: false; error: string };

export async function updateClientDocumentAction(documentId: string, input: { name: string; kind: ClientDocumentKind; consultationId: string | null; animalId: string | null }): Promise<ClientDocumentResult> {
  const user = await requireUser();
  const db = await currentDb();
  const existing = await db.clientDocument.findFirst({ where: { id: documentId, ...visibleDocumentsWhere(user) }, select: { clientId: true } });
  if (!existing) return { ok: false, error: "Document introuvable." };
  if (input.kind === "FACTURE" && !canHandleInvoices(user)) return { ok: false, error: "Les factures sont réservées aux comptes qui ont le droit « Finances »." };

  // Document d'un client supprimé : seuls son nom et son type changent.
  if (!existing.clientId && (input.animalId || input.consultationId)) return { ok: false, error: "Ce client n’existe plus : le document ne peut être rattaché à rien." };
  const name = input.name.trim().slice(0, 120);
  if (!name) return { ok: false, error: "Donnez un nom au document." };
  if (!isClientDocumentKind(input.kind)) return { ok: false, error: "Précisez le type de document." };

  let animalId = input.animalId;
  const consultationId = input.consultationId;
  if (consultationId) {
    const consultation = await db.consultation.findUnique({ where: { id: consultationId }, select: { animalId: true, animal: { select: { clientId: true } } } });
    if (!consultation || consultation.animal.clientId !== existing.clientId) return { ok: false, error: "Cette séance n’appartient pas à ce client." };
    animalId = consultation.animalId;
  } else if (animalId) {
    const animal = await db.animal.findUnique({ where: { id: animalId }, select: { clientId: true } });
    if (!animal || animal.clientId !== existing.clientId) return { ok: false, error: "Cet animal n’appartient pas à ce client." };
  }

  const updated = await db.clientDocument.update({
    where: { id: documentId },
    data: { name, kind: input.kind, animalId, consultationId },
    select: clientDocumentSelect,
  });
  await logAudit({ userId: user.id, action: "CLIENT_DOCUMENT_UPDATED", entityType: "Client", entityId: existing.clientId ?? undefined, metadata: { documentId } });
  revalidateDocument(existing.clientId);
  return { ok: true, document: mapClientDocument(updated) };
}

export async function deleteClientDocumentAction(documentId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const db = await currentDb();
  const existing = await db.clientDocument.findFirst({ where: { id: documentId, ...visibleDocumentsWhere(user) }, select: { clientId: true, kind: true, createdByUserId: true } });
  if (!existing) return { ok: false, error: "Document introuvable." };
  // Même règle que les comptes rendus du Studio : on retire les siens ; ceux
  // des autres, avec la permission de gérer les documents.
  if (existing.createdByUserId !== user.id && !hasPermission(user, "MANAGE_DOCUMENTS")) {
    return { ok: false, error: "Vous ne pouvez retirer que les documents que vous avez ajoutés." };
  }

  await db.clientDocument.delete({ where: { id: documentId } });
  await logAudit({ userId: user.id, action: "CLIENT_DOCUMENT_DELETED", entityType: "Client", entityId: existing.clientId ?? undefined, metadata: { documentId, kind: existing.kind } });
  revalidateDocument(existing.clientId);
  return { ok: true };
}
