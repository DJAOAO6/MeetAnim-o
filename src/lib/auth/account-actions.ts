"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { getSessionPayload } from "@/lib/auth/session";
import { openSession } from "@/lib/auth/session-store";
import { hashPassword, verifyPassword } from "@/lib/auth/credentials";
import { passwordSchema } from "@/lib/auth/password-policy";
import { logAudit } from "@/lib/audit";
import { consumeAttempt } from "@/lib/rate-limit";
import { rateLimitKey } from "@/lib/privacy";
import { hasPermission } from "@/lib/auth/permissions";
import { currentDb } from "@/lib/organization";
import { imageProblem } from "@/lib/images/validate-image";

/**
 * « Mon compte » (audit 2026-10, FONC-03, SEC-04, SEC-07) : chacun gère ses
 * propres accès, sans passer par l'administrateur ni par « mot de passe
 * oublié ». Jamais pendant une assistance : la plateforme n'a pas à changer
 * le mot de passe ni la double authentification de quelqu'un.
 */

export type AccountSession = { id: string; createdAt: string; userAgent: string | null; current: boolean };
/** Téléphone et photo : ceux de Mon cabinet, pour qui peut le modifier (une seule source). */
export type AccountCabinetFields = { phone: string; photo: string };
export type AccountOverview = {
  email: string;
  firstName: string;
  lastName: string;
  passwordChangedAt: string;
  twoFactorEnabled: boolean;
  platformAdmin: boolean;
  sessions: AccountSession[];
  cabinet: AccountCabinetFields | null;
};
export type OwnProfileInput = { firstName: string; lastName: string; cabinet?: AccountCabinetFields };
export type AccountResult = { ok: true; message: string } | { ok: false; error: string };

const ASSISTANCE_REFUSAL = "Pendant une assistance, ces réglages restent à la main du titulaire du compte.";
const ACCOUNT_ATTEMPTS = 5;
const ACCOUNT_WINDOW_MS = 15 * 60 * 1000;

/** Chaque essai de mot de passe compte, pour qu'une session volée ne serve pas à le deviner. */
async function passwordMatches(userId: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await consumeAttempt(rateLimitKey("account:password", userId), ACCOUNT_ATTEMPTS, ACCOUNT_WINDOW_MS))) {
    return { ok: false, error: "Trop d’essais. Réessayez dans un quart d’heure." };
  }
  const account = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!account || !(await verifyPassword(account.passwordHash, password))) return { ok: false, error: "Mot de passe actuel incorrect." };
  return { ok: true };
}

export async function getAccountOverview(): Promise<AccountOverview> {
  const user = await requireUser({ allowUnverified: true });
  const payload = await getSessionPayload();
  const sessions = await prisma.session.findMany({
    where: { userId: user.id, revokedAt: null, impersonatorId: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, userAgent: true },
  });
  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordChangedAt: true } });
  const cabinet = hasPermission(user, "MANAGE_PUBLIC_SETTINGS") ? await (await currentDb()).businessProfile.findFirst({ select: { phone: true, photo: true } }) : null;
  return {
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    passwordChangedAt: (account?.passwordChangedAt ?? new Date()).toISOString(),
    cabinet: cabinet ? { phone: cabinet.phone ?? "", photo: cabinet.photo ?? "" } : null,
    twoFactorEnabled: user.twoFactorEnabled,
    platformAdmin: user.platformAdmin,
    sessions: sessions.map((session) => ({ id: session.id, createdAt: session.createdAt.toISOString(), userAgent: session.userAgent, current: session.id === payload?.sid })),
  };
}

export async function changePasswordAction(_state: AccountResult | undefined, formData: FormData): Promise<AccountResult> {
  const user = await requireUser({ allowUnverified: true });
  if (user.assistance) return { ok: false, error: ASSISTANCE_REFUSAL };

  const current = String(formData.get("currentPassword") ?? "");
  const next = String(formData.get("newPassword") ?? "");
  const confirmation = String(formData.get("confirmPassword") ?? "");
  if (next !== confirmation) return { ok: false, error: "Les deux nouveaux mots de passe ne correspondent pas." };
  const validation = passwordSchema.safeParse(next);
  if (!validation.success) return { ok: false, error: validation.error.issues[0]?.message ?? "Mot de passe invalide." };
  const check = await passwordMatches(user.id, current);
  if (!check.ok) return check;

  // Toutes les sessions du compte tombent (un ancien appareil, ou quelqu'un
  // qui connaissait l'ancien mot de passe) ; celle-ci est rouverte aussitôt.
  const now = new Date();
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next), passwordChangedAt: now } });
  await prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
  await prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: now } });
  await openSession(user.id);
  await logAudit({ userId: user.id, action: "USER_UPDATED", entityType: "User", entityId: user.id, metadata: { password: "changed" } });
  revalidatePath("/dashboard/parametres/compte");
  return { ok: true, message: "Mot de passe changé. Vos autres appareils ont été déconnectés." };
}

export async function setOwnTwoFactorAction(enabled: boolean, currentPassword: string): Promise<AccountResult> {
  const user = await requireUser({ allowUnverified: true });
  if (user.assistance) return { ok: false, error: ASSISTANCE_REFUSAL };
  // Un compte de plateforme ouvre tous les espaces : la double
  // authentification lui est imposée (platform/access.ts).
  if (!enabled && user.platformAdmin) return { ok: false, error: "Un compte de super-administration garde la double authentification." };
  const check = await passwordMatches(user.id, currentPassword);
  if (!check.ok) return check;

  await prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: enabled } });
  await logAudit({ userId: user.id, action: "USER_UPDATED", entityType: "User", entityId: user.id, metadata: { twoFactorEnabled: enabled, self: true } });
  revalidatePath("/dashboard/parametres/compte");
  return { ok: true, message: enabled ? "Double authentification activée : un code vous sera demandé à chaque connexion." : "Double authentification désactivée." };
}

export async function revokeOtherSessionsAction(): Promise<AccountResult> {
  const user = await requireUser({ allowUnverified: true });
  if (user.assistance) return { ok: false, error: ASSISTANCE_REFUSAL };
  const payload = await getSessionPayload();
  const { count } = await prisma.session.updateMany({
    where: { userId: user.id, revokedAt: null, impersonatorId: null, ...(payload?.sid ? { id: { not: payload.sid } } : {}) },
    data: { revokedAt: new Date() },
  });
  await logAudit({ userId: user.id, action: "USER_UPDATED", entityType: "User", entityId: user.id, metadata: { sessionsRevoked: count } });
  revalidatePath("/dashboard/parametres/compte");
  return { ok: true, message: count > 0 ? `${count} autre${count > 1 ? "s" : ""} session${count > 1 ? "s" : ""} déconnectée${count > 1 ? "s" : ""}.` : "Aucune autre session ouverte." };
}

/**
 * Profil de Mon compte (Paramètres › Mon compte, décembre 2026) : prénom et
 * nom du compte ; téléphone et photo de Mon cabinet pour qui a le droit de le
 * modifier. L'e-mail sert à se connecter : il ne change pas ici.
 */
export async function updateOwnProfileAction(input: OwnProfileInput): Promise<AccountResult> {
  const user = await requireUser({ allowUnverified: true });
  if (user.assistance) return { ok: false, error: ASSISTANCE_REFUSAL };
  const firstName = String(input?.firstName ?? "").trim();
  const lastName = String(input?.lastName ?? "").trim();
  if (!firstName || !lastName) return { ok: false, error: "Le prénom et le nom sont obligatoires." };
  if (firstName.length > 80 || lastName.length > 80) return { ok: false, error: "Le prénom et le nom tiennent en 80 caractères." };

  let cabinetUpdate: { id: string; phone: string; photo: string } | null = null;
  if (input.cabinet) {
    if (!hasPermission(user, "MANAGE_PUBLIC_SETTINGS")) return { ok: false, error: "Vous n'avez pas la permission de modifier Mon cabinet." };
    const db = await currentDb();
    const existing = await db.businessProfile.findFirst({ select: { id: true, photo: true } });
    if (!existing) return { ok: false, error: "Renseignez d’abord Mon cabinet." };
    const phone = String(input.cabinet.phone ?? "").trim();
    if (phone.length > 30) return { ok: false, error: "Numéro de téléphone trop long." };
    const photo = String(input.cabinet.photo ?? "");
    if (photo !== existing.photo) {
      const problem = imageProblem(photo, { maxChars: 800_000, allowInitials: true });
      if (problem) return { ok: false, error: problem };
    }
    cabinetUpdate = { id: existing.id, phone, photo };
  }

  await prisma.user.update({ where: { id: user.id }, data: { firstName, lastName } });
  if (cabinetUpdate) {
    const db = await currentDb();
    await db.businessProfile.update({ where: { id: cabinetUpdate.id }, data: { phone: cabinetUpdate.phone, photo: cabinetUpdate.photo } });
  }
  await logAudit({ userId: user.id, action: "USER_UPDATED", entityType: "User", entityId: user.id, metadata: { profile: "self", cabinet: Boolean(cabinetUpdate) } });
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: "Profil enregistré." };
}
