import { z } from "zod";

export const geocodedAddressSchema = z.object({
  id: z.string(),
  label: z.string(),
  houseNumber: z.string().optional(),
  street: z.string().optional(),
  postcode: z.string().regex(/^\d{5}$/),
  city: z.string().min(1),
  citycode: z.string().optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export type GeocodedAddress = z.infer<typeof geocodedAddressSchema>;

export type AddressSearchResponse =
  | { results: GeocodedAddress[] }
  | { results: GeocodedAddress[]; error: "network" | "upstream" };

/**
 * Ligne « voie » d'une adresse choisie dans les suggestions : « 1 Rue du
 * Port », sans le code postal ni la ville, qui ont leurs propres champs.
 * Recette du 2026-12-15 (QA-05) : le libellé complet allait dans le champ
 * adresse, et le code postal et la ville se lisaient deux fois.
 */
export function streetLineOf(result: Pick<GeocodedAddress, "label" | "houseNumber" | "street" | "postcode" | "city">): string {
  if (result.street) return [result.houseNumber, result.street].filter(Boolean).join(" ");
  const stripped = stripLocality(result.label, result.postcode, result.city);
  return stripped || result.label;
}

/** Retire « 76600 Le Havre » en fin de ligne, s'il y est. */
export function stripLocality(line: string, postalCode: string | undefined, city: string | undefined): string {
  const locality = [postalCode, city].filter(Boolean).join(" ").trim();
  const trimmed = line.trim();
  if (!locality) return trimmed;
  return trimmed.toLowerCase().endsWith(locality.toLowerCase())
    ? trimmed.slice(0, trimmed.length - locality.length).replace(/[\s,]+$/, "")
    : trimmed;
}
