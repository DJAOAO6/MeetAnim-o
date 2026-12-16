import type { ScopedPrismaClient } from "@/lib/db";
import { contrastRatio, themeDerivedColors, type PublicPageConfig, type PublicPageTheme } from "@/data/public-page";
import { PLATFORM_THEME, appUrl, type EmailIdentity, type EmailTheme } from "@/lib/email/design";
import { publicPhotoOf } from "@/lib/public-photo";
import { publishedPublicPageOf } from "@/lib/public-page-published";

/** Ce qu'il faut du profil pour présenter le professionnel dans un e-mail. */
export type EmailIdentitySource = {
  firstName: string;
  lastName: string;
  profession: string;
  company: string;
  slug: string;
  photo: string | null;
  logo: string | null;
};

/** Un e-mail au client ne doit jamais avoir de boutons illisibles (texte blanc). */
const MIN_CONTRAST_ON_WHITE = 4.5;

/**
 * Les couleurs de l'e-mail, celles de la page publiée : les mêmes calculs
 * que publicThemeStyle (themeDerivedColors), pas une copie. Une couleur
 * principale trop claire pour porter un texte blanc : couleurs 1002 Pattes
 * pour tout l'e-mail.
 */
export function emailThemeOf(theme: Pick<PublicPageTheme, "preset" | "primaryColor" | "backgroundColor">): EmailTheme {
  if (!/^#[0-9a-f]{6}$/i.test(theme.primaryColor) || contrastRatio(theme.primaryColor, "#ffffff") < MIN_CONTRAST_ON_WHITE) return PLATFORM_THEME;
  const derived = themeDerivedColors(theme);
  return { primary: theme.primaryColor, background: theme.backgroundColor, tint: derived.tint, line: derived.line, ink: derived.ink };
}

function initialsOf(firstName: string, lastName: string, company: string): string {
  const letters = [firstName, lastName].map((part) => part.trim().charAt(0)).join("") || company.trim().charAt(0);
  return letters.toLocaleUpperCase("fr-FR") || "?";
}

/** Nom, sous-titre et initiales : sans base, donc jamais en échec. */
function baseIdentity(professional: EmailIdentitySource): EmailIdentity {
  const name = `${professional.firstName} ${professional.lastName}`.trim() || professional.company.trim();
  const company = professional.company.trim();
  // Comme l'en-tête de la page : pas l'entreprise deux fois.
  const subtitle = [professional.profession.trim(), company && company !== name ? company : ""].filter(Boolean).join(" · ");
  return { name, subtitle, photoUrl: "", initials: initialsOf(professional.firstName, professional.lastName, professional.company), theme: PLATFORM_THEME };
}

/**
 * Le professionnel tel que ses clients le reconnaissent, pour l'en-tête des
 * e-mails qu'ils reçoivent : nom, métier, photo (servie par
 * /reserver/[slug]/photo) et couleurs de sa page publiée.
 *
 * Passe par le `db` reçu (le planificateur n'a pas de session). Ne lève
 * jamais : un problème de photo ou de thème ne doit pas empêcher une
 * confirmation de partir ; on journalise et l'e-mail part aux couleurs
 * 1002 Pattes. `loadPage` : pour les tests.
 */
export async function emailIdentityOf(
  db: ScopedPrismaClient,
  professional: EmailIdentitySource,
  loadPage: (db: ScopedPrismaClient) => Promise<PublicPageConfig> = publishedPublicPageOf,
): Promise<EmailIdentity> {
  const identity = baseIdentity(professional);
  try {
    const photo = publicPhotoOf(professional);
    const photoUrl = photo ? `${appUrl()}/reserver/${encodeURIComponent(professional.slug)}/photo?v=${photo.version}` : "";
    const page = await loadPage(db);
    return { ...identity, photoUrl, theme: emailThemeOf(page.theme) };
  } catch (error) {
    console.error("[email] Identité du professionnel indisponible, e-mail aux couleurs 1002 Pattes", { slug: professional.slug, error: error instanceof Error ? error.message : String(error) });
    return identity;
  }
}
