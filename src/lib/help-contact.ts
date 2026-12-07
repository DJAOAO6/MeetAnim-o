import "server-only";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { currentDb } from "@/lib/organization";

export type HelpContact = {
  /** « Pauline Fournier » */
  name: string;
  /** Pour qui s'adresser à ce contact : titulaire de l'espace, ou responsable de 1002 Pattes. */
  role: "OWNER" | "PLATFORM";
  email: string | null;
  phone: string | null;
};

/**
 * Qui contacter en cas de question (décision de Loïc du 2026-12-07) : le
 * professionnel titulaire de l'espace. Pour le titulaire lui-même, le
 * responsable de 1002 Pattes (le titulaire de l'espace de la plateforme).
 */
export async function getHelpContact(): Promise<HelpContact | null> {
  const user = await requireUser();

  if (user.role !== "ADMIN") {
    const db = await currentDb();
    const profile = await db.businessProfile.findFirst({ select: { firstName: true, lastName: true, email: true, phone: true } });
    if (profile) return { role: "OWNER", name: `${profile.firstName} ${profile.lastName}`.trim(), email: profile.email || null, phone: profile.phone || null };
    const owner = await db.user.findFirst({ where: { role: "ADMIN", active: true }, select: { firstName: true, lastName: true, email: true }, orderBy: { createdAt: "asc" } });
    return owner ? { role: "OWNER", name: `${owner.firstName} ${owner.lastName}`.trim(), email: owner.email, phone: null } : null;
  }

  // Lecture hors cloisonnement, limitée au nom et aux coordonnées publiques
  // du responsable de la plateforme (celles de sa page de réservation).
  const platformOwner = await prisma.user.findFirst({
    where: { platformAdmin: true, active: true },
    orderBy: { createdAt: "asc" },
    select: { firstName: true, lastName: true, email: true, organizationId: true },
  });
  if (!platformOwner) return null;
  const profile = platformOwner.organizationId
    ? await prisma.businessProfile.findFirst({ where: { organizationId: platformOwner.organizationId }, select: { phone: true } })
    : null;
  return { role: "PLATFORM", name: `${platformOwner.firstName} ${platformOwner.lastName}`.trim(), email: platformOwner.email, phone: profile?.phone || null };
}
