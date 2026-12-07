import { getCurrentUser } from "@/lib/auth/dal";
import { currentDb } from "@/lib/organization";
import { asciiFileName, visibleDocumentsWhere } from "@/lib/client-documents";

/**
 * Le fichier d'un document joint, pour un compte connecté de son cabinet
 * (le client cloisonné ne trouve pas celui d'un autre espace). Ouvert dans
 * le navigateur ; `?telecharger` le propose en téléchargement.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user?.organizationId) return new Response("Not found", { status: 404 });

  const { id } = await context.params;
  const db = await currentDb();
  const document = await db.clientDocument.findFirst({ where: { id, ...visibleDocumentsWhere(user) }, select: { data: true, mimeType: true, fileName: true } });
  if (!document) return new Response("Not found", { status: 404 });

  const download = new URL(request.url).searchParams.has("telecharger");
  const disposition = `${download ? "attachment" : "inline"}; filename="${asciiFileName(document.fileName)}"; filename*=UTF-8''${encodeURIComponent(document.fileName)}`;

  return new Response(Buffer.from(document.data), {
    headers: {
      "Content-Type": document.mimeType,
      "Content-Disposition": disposition,
      "Content-Length": String(document.data.byteLength),
      "Cache-Control": "private, no-store",
    },
  });
}
