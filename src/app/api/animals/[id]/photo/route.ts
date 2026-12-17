import { getCurrentUser } from "@/lib/auth/dal";
import { currentDb } from "@/lib/organization";
import { decodePublicPhoto } from "@/lib/public-photo";

/**
 * Photo d'un animal, pour l'agenda, la gestion des rendez-vous et les
 * notifications (chantier 7). Elle est enregistrée en data: sur la fiche ;
 * l'envoyer avec chaque rendez-vous alourdirait chaque page, d'où cette
 * adresse, que le navigateur garde en cache.
 *
 * - Réservée à l'espace connecté (currentDb cloisonne par espace) : l'animal
 *   d'un autre espace répond 404, comme un animal inconnu.
 * - JPEG, PNG et WebP vérifiés sur leurs octets ; jamais de SVG.
 * - Cache privé : `?v=` change quand la fiche de l'animal change.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

  const user = await getCurrentUser();
  if (!user?.organizationId) return notFound();
  const { id } = await context.params;
  const db = await currentDb();
  const animal = await db.animal.findUnique({ where: { id }, select: { photo: true } });
  const photo = decodePublicPhoto(animal?.photo);
  if (!photo) return notFound();

  return new Response(new Uint8Array(photo.bytes), {
    status: 200,
    headers: {
      "Content-Type": photo.contentType,
      "Content-Length": String(photo.bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
      ETag: `"${photo.version}"`,
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
