import { dbForSlug } from "@/lib/organization";
import { publicPhotoOf } from "@/lib/public-photo";

/**
 * Photo du professionnel (à défaut son logo), pour l'en-tête des e-mails aux
 * clients : Gmail retire les images en data:, c'est ainsi qu'elles sont
 * enregistrées.
 *
 * - Espace inconnu, suspendu, non vérifié ou pas encore configuré : 404,
 *   comme sa page (dbForSlug). Initiales seules : 404.
 * - JPEG, PNG et WebP vérifiés sur leurs octets ; jamais de SVG, jamais de
 *   redirection vers une adresse externe.
 * - L'adresse ne porte que le lien du cabinet et une empreinte de l'image
 *   (`?v=`, pour changer quand la photo change) : aucun identifiant de
 *   client ni de message, une image d'e-mail ne doit pas dire qui l'a ouverte.
 */
export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

  const db = await dbForSlug(slug);
  if (!db) return notFound();
  const profile = await db.businessProfile.findFirst({ select: { photo: true, logo: true } });
  const photo = profile ? publicPhotoOf(profile) : null;
  if (!photo) return notFound();

  return new Response(new Uint8Array(photo.bytes), {
    status: 200,
    headers: {
      "Content-Type": photo.contentType,
      "Content-Length": String(photo.bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=86400",
      ETag: `"${photo.version}"`,
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
