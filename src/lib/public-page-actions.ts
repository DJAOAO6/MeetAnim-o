"use server";

import { requireModule } from "@/lib/module-access";
import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { currentDb, dbForSlug, moduleOpenFor, readDb } from "@/lib/organization";
import { logSettingsChange } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { hasPermission } from "@/lib/auth/permissions";
import { DEFAULT_PUBLIC_PAGE, normalizePublicPage, type PublicPageConfig } from "@/data/public-page";
import { publishedPublicPageOf } from "@/lib/public-page-published";
import { flagsOf, withFlags, type SectionFlags } from "@/lib/public-page-flags";

export type PublicPageState = {
  draft: PublicPageConfig;
  published: PublicPageConfig | null;
  publishedAt: string | null;
  /** Vrai quand le brouillon diffère de ce que voient les visiteurs. */
  hasUnpublishedChanges: boolean;
};

function sameConfig(a: PublicPageConfig, b: PublicPageConfig | null): boolean {
  return b !== null && JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Brouillon et version publiée de la page. Le brouillon part de la version
 * publiée quand il n'existe pas encore : ouvrir l'éditeur ne doit jamais
 * afficher autre chose que la page réellement en ligne.
 */
export async function getPublicPageState(): Promise<PublicPageState> {
  const db = await currentDb();
  const profile = await db.businessProfile.findFirst({
    select: { publicPageDraft: true, publicPagePublished: true, publicPagePublishedAt: true, showAddressPublicly: true, showHoursPublicly: true },
  });

  const flags: SectionFlags = { showAddressPublicly: profile?.showAddressPublicly ?? true, showHoursPublicly: profile?.showHoursPublicly ?? true };
  const published = profile?.publicPagePublished ? withFlags(normalizePublicPage(profile.publicPagePublished), flags) : null;
  const draft = withFlags(profile?.publicPageDraft
    ? normalizePublicPage(profile.publicPageDraft)
    : published ?? DEFAULT_PUBLIC_PAGE, flags);

  return {
    draft,
    published,
    publishedAt: profile?.publicPagePublishedAt?.toISOString() ?? null,
    hasUnpublishedChanges: !sameConfig(draft, published),
  };
}

/**
 * Configuration appliquée par la page publique. Rien de publié = page
 * d'origine : un professionnel qui n'a jamais ouvert l'éditeur garde
 * exactement la page qu'il avait.
 */
export async function getPublishedPublicPage(slug?: string): Promise<PublicPageConfig> {
  // Avec un lien : la page de ce cabinet. Sans lien : celle du compte
  // connecté, pour l'aperçu de l'éditeur.
  const db = slug === undefined ? await readDb() : await dbForSlug(slug);
  if (!db) return DEFAULT_PUBLIC_PAGE;
  return publishedPublicPageOf(db);
}

export type PublicPageActionResult = { ok: true; state: PublicPageState } | { ok: false; error: string };

async function requireEditor(): Promise<{ ok: true; profileId: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const db = await currentDb();
  if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) {
    return { ok: false, error: "Vous n'avez pas la permission de modifier la page publique." };
  }
  const profile = await db.businessProfile.findFirst({ select: { id: true } });
  if (!profile) return { ok: false, error: "Aucun profil professionnel n'est encore configuré." };
  return { ok: true, profileId: profile.id };
}

/** Enregistre le brouillon. Sans effet sur ce que voient les visiteurs. */
export async function savePublicPageDraftAction(config: PublicPageConfig): Promise<PublicPageActionResult> {
  await requireModule("PUBLIC_PAGE");
  const db = await currentDb();
  const access = await requireEditor();
  if (!access.ok) return access;

  try {
    await db.businessProfile.update({
      where: { id: access.profileId },
      data: { publicPageDraft: normalizePublicPage(config) },
    });
  } catch (error) {
    console.error("[page publique] Échec de l'enregistrement du brouillon", error);
    return { ok: false, error: "Le brouillon n'a pas pu être enregistré. Réessayez dans un instant." };
  }

  return { ok: true, state: await getPublicPageState() };
}

/**
 * Publie le brouillon. C'est le seul moment où la page vue par les clients
 * change ; la page publique est revalidée dans la foulée.
 */
export async function publishPublicPageAction(config: PublicPageConfig): Promise<PublicPageActionResult> {
  await requireModule("PUBLIC_PAGE");
  const db = await currentDb();
  const access = await requireEditor();
  if (!access.ok) return access;

  const normalized = normalizePublicPage(config);
  try {
    await db.businessProfile.update({
      where: { id: access.profileId },
      data: { publicPageDraft: normalized, publicPagePublished: normalized, publicPagePublishedAt: new Date(), ...flagsOf(normalized) },
    });
  } catch (error) {
    console.error("[page publique] Échec de la publication", error);
    return { ok: false, error: "La page n'a pas pu être publiée. Réessayez dans un instant." };
  }

  revalidatePath("/reserver/[slug]", "page");
  await logSettingsChange("public-page-published");
  return { ok: true, state: await getPublicPageState() };
}

/** Ramène le brouillon à la version publiée, ou à la page d'origine. */
export async function discardPublicPageDraftAction(): Promise<PublicPageActionResult> {
  await requireModule("PUBLIC_PAGE");
  const db = await currentDb();
  const access = await requireEditor();
  if (!access.ok) return access;

  try {
    // Prisma.DbNull, pas null : on efface la valeur en base plutôt que de
    // demander à ne rien changer.
    await db.businessProfile.update({
      where: { id: access.profileId },
      data: { publicPageDraft: Prisma.DbNull },
    });
  } catch (error) {
    console.error("[page publique] Échec de l'abandon du brouillon", error);
    return { ok: false, error: "Les modifications n'ont pas pu être annulées. Réessayez dans un instant." };
  }

  return { ok: true, state: await getPublicPageState() };
}

/**
 * Rétablit la présentation d'origine : brouillon et version publiée sont
 * effacés, la page publique revient exactement à ce qu'elle était avant toute
 * personnalisation. C'est le filet de sécurité de l'éditeur — on peut tout
 * essayer sans craindre de ne pas savoir revenir en arrière.
 *
 * Contrairement à l'abandon du brouillon, cette action change ce que voient
 * les clients : la page publique est donc revalidée.
 */
export async function resetPublicPageAction(): Promise<PublicPageActionResult> {
  await requireModule("PUBLIC_PAGE");
  const db = await currentDb();
  const access = await requireEditor();
  if (!access.ok) return access;

  try {
    await db.businessProfile.update({
      where: { id: access.profileId },
      // La page d'origine montre l'adresse et les horaires : leur œil est
      // le seul interrupteur, il revient à « visible » avec le reste.
      data: { publicPageDraft: Prisma.DbNull, publicPagePublished: Prisma.DbNull, publicPagePublishedAt: null, showAddressPublicly: true, showHoursPublicly: true },
    });
  } catch (error) {
    console.error("[page publique] Échec du rétablissement de la page d'origine", error);
    return { ok: false, error: "La page n'a pas pu être rétablie. Réessayez dans un instant." };
  }

  revalidatePath("/reserver/[slug]", "page");
  await logSettingsChange("public-page-reset");
  return { ok: true, state: await getPublicPageState() };
}
