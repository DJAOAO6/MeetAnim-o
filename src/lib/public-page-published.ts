import type { ScopedPrismaClient } from "@/lib/db";
import { DEFAULT_PUBLIC_PAGE, normalizePublicPage, type PublicPageConfig } from "@/data/public-page";

/**
 * La page publiée d'un espace, lue par le `db` reçu : la page publique (par
 * son lien), l'aperçu de l'éditeur (session), et les e-mails, que le
 * planificateur envoie sans session.
 *
 * Rien de publié = page d'origine : un professionnel qui n'a jamais ouvert
 * l'éditeur garde exactement la page qu'il avait. Sans le module, la page
 * d'origine aussi : la version composée reste en base, prête à revenir si le
 * module est rouvert. Jamais le brouillon. `moduleOpen` : pour les tests.
 */
export async function publishedPublicPageOf(
  db: ScopedPrismaClient,
  // Chargé à la demande : organization ne se charge que côté serveur Next
  // (server-only), et ce fichier doit rester testable seul.
  moduleOpen: (db: ScopedPrismaClient) => Promise<boolean> = async (scoped) => (await import("@/lib/organization")).moduleOpenFor(scoped, "PUBLIC_PAGE"),
): Promise<PublicPageConfig> {
  if (!(await moduleOpen(db))) return DEFAULT_PUBLIC_PAGE;
  const profile = await db.businessProfile.findFirst({ select: { publicPagePublished: true } });
  return profile?.publicPagePublished ? normalizePublicPage(profile.publicPagePublished) : DEFAULT_PUBLIC_PAGE;
}
