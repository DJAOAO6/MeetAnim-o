import { getCurrentUser } from "@/lib/auth/dal";
import { currentDb } from "@/lib/organization";
import { logAudit } from "@/lib/audit";
import { clientDocumentSelect, mapClientDocument } from "@/lib/clients";
import { CLIENT_DOCUMENT_MAX_BYTES, canHandleInvoices, defaultDocumentName, detectClientDocumentFile, isClientDocumentKind } from "@/lib/client-documents";

/**
 * Joindre un fichier (compte rendu, facture, autre) à la fiche d'un client,
 * et si besoin à l'un de ses animaux et à l'une de ses séances.
 *
 * Une adresse d'API plutôt qu'une action serveur : un PDF de plusieurs Mo
 * dépasserait la limite des actions (6 Mo, next.config.ts), et le fichier
 * voyage tel quel, sans passer par du base64.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user?.organizationId) return Response.json({ ok: false, error: "Introuvable." }, { status: 404 });

  // Envoi depuis le logiciel seulement (le cookie de session, « lax », n'est
  // déjà pas joint à un envoi venu d'un autre site).
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) {
    return Response.json({ ok: false, error: "Envoi refusé." }, { status: 403 });
  }
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > CLIENT_DOCUMENT_MAX_BYTES + 64 * 1024) return tooLarge();

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ ok: false, error: "Le fichier n’a pas pu être lu." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return Response.json({ ok: false, error: "Choisissez un fichier." }, { status: 400 });
  if (file.size > CLIENT_DOCUMENT_MAX_BYTES) return tooLarge();

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectClientDocumentFile(bytes);
  if (!detected) return Response.json({ ok: false, error: "Seuls les PDF et les images (JPG, PNG, WebP) peuvent être joints." }, { status: 415 });

  const kind = form.get("kind");
  if (!isClientDocumentKind(kind)) return Response.json({ ok: false, error: "Précisez le type de document." }, { status: 400 });
  if (kind === "FACTURE" && !canHandleInvoices(user)) return Response.json({ ok: false, error: "Les factures sont réservées aux comptes qui ont le droit « Finances »." }, { status: 403 });
  const fileName = (file.name || "document").slice(0, 200);
  const rawName = form.get("name");
  const name = (typeof rawName === "string" && rawName.trim() ? rawName.trim() : defaultDocumentName(fileName)).slice(0, 120);

  const { id: clientId } = await context.params;
  const db = await currentDb();
  const client = await db.client.findUnique({ where: { id: clientId }, select: { id: true } });
  if (!client) return Response.json({ ok: false, error: "Client introuvable." }, { status: 404 });

  const link = await resolveLink(db, clientId, stringOrNull(form.get("animalId")), stringOrNull(form.get("consultationId")));
  if (!link.ok) return Response.json({ ok: false, error: link.error }, { status: 400 });

  const created = await db.clientDocument.create({
    data: {
      clientId,
      animalId: link.animalId,
      consultationId: link.consultationId,
      kind,
      name,
      fileName,
      type: detected.type,
      mimeType: detected.mimeType,
      size: bytes.byteLength,
      data: bytes,
      createdByUserId: user.id,
    },
    select: clientDocumentSelect,
  });
  await logAudit({ userId: user.id, action: "CLIENT_DOCUMENT_ADDED", entityType: "Client", entityId: clientId, metadata: { documentId: created.id, kind } });

  return Response.json({ ok: true, document: mapClientDocument(created) });
}

function tooLarge() {
  return Response.json({ ok: false, error: "Le fichier dépasse 10 Mo." }, { status: 413 });
}

function stringOrNull(value: FormDataEntryValue | null): string | null {
  return typeof value === "string" && value ? value : null;
}

type LinkDb = Awaited<ReturnType<typeof currentDb>>;

/**
 * L'animal et la séance doivent être ceux de ce client. Une séance suffit à
 * désigner son animal.
 */
async function resolveLink(db: LinkDb, clientId: string, animalId: string | null, consultationId: string | null): Promise<{ ok: true; animalId: string | null; consultationId: string | null } | { ok: false; error: string }> {
  if (consultationId) {
    const consultation = await db.consultation.findUnique({ where: { id: consultationId }, select: { animalId: true, animal: { select: { clientId: true } } } });
    if (!consultation || consultation.animal.clientId !== clientId || (animalId && consultation.animalId !== animalId)) {
      return { ok: false, error: "Cette séance n’appartient pas à ce client." };
    }
    return { ok: true, animalId: consultation.animalId, consultationId };
  }
  if (animalId) {
    const animal = await db.animal.findUnique({ where: { id: animalId }, select: { clientId: true } });
    if (!animal || animal.clientId !== clientId) return { ok: false, error: "Cet animal n’appartient pas à ce client." };
  }
  return { ok: true, animalId, consultationId: null };
}
