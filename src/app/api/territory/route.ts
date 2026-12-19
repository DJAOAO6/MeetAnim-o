import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/dal";
import { loadTerritory, TERRITORY_TYPES } from "@/lib/territory";

/**
 * Contour d'un territoire, pour la carte clients : commune, département ou
 * région, allégé et mis en cache.
 *
 * Sources officielles, sans clé :
 *  - commune : geo.api.gouv.fr (contour fourni directement, léger) ;
 *  - département et région : Géoplateforme IGN, Admin Express (geo.api.gouv
 *    .fr ne fournit pas leur géométrie). Réponse lente et variable (1 à
 *    30 s) : d'où le cache, les contours ne changeant qu'une fois par an.
 *
 * Réservée aux comptes connectés : ce n'est pas un relais public.
 */

const querySchema = z.object({
  type: z.enum(TERRITORY_TYPES),
  // Codes INSEE : 5 caractères pour une commune (2A/2B en Corse), 2 à 3 pour
  // un département, 2 pour une région.
  code: z.string().regex(/^[0-9AB]{2,5}$/),
});

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = querySchema.safeParse({ type: request.nextUrl.searchParams.get("type"), code: request.nextUrl.searchParams.get("code") });
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const territory = await loadTerritory(parsed.data.type, parsed.data.code);
  if (!territory) return NextResponse.json({ error: "unavailable" }, { status: 502 });
  return NextResponse.json(territory, { headers: { "Cache-Control": "private, max-age=86400" } });
}
