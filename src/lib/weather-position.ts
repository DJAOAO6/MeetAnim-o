import { z } from "zod";

const schema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});

/**
 * Position envoyée par le navigateur, ou null s'il n'en donne pas : on prend
 * alors celle du cabinet. Un paramètre absent vaut `null`, que la conversion
 * en nombre changeait en 0 : c'était la météo du golfe de Guinée.
 */
export function browserPosition(params: URLSearchParams): { lat: number; lon: number } | null {
  const parsed = schema.safeParse({ lat: params.get("lat") || undefined, lon: params.get("lon") || undefined });
  return parsed.success ? parsed.data : null;
}
