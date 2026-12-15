/**
 * Liens publics du professionnel (site, Facebook, Instagram, LinkedIn) : ils
 * deviennent des liens cliquables sur la page de réservation. Seuls http et
 * https passent ; « instagram.com/pauline », tapé sans schéma, reçoit
 * https://. Tout le reste (javascript:, data:, texte qui ne s'analyse pas)
 * est refusé, à l'enregistrement comme à l'affichage : des valeurs plus
 * anciennes que cette règle sont déjà en base.
 */
export function safeHttpUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  // Un schéma explicite (« javascript: », « data: », « mailto: »…) est jugé
  // tel quel ; sans schéma, c'est une adresse web à compléter.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^[^:/]+:\d+(\/|$)/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed.replace(/^\/+/, "")}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  // Un nom de domaine, avec au moins un point : « pauline » seul n'est pas une adresse.
  if (!url.hostname.includes(".") || url.username || url.password) return null;
  return url.toString();
}

export const PUBLIC_LINK_LABELS = {
  website: "Site internet",
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
} as const;

export type PublicLinkField = keyof typeof PUBLIC_LINK_LABELS;
