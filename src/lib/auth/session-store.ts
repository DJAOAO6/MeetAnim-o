import "server-only";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/dal";
import { createSession, deleteSession, extendSession, getSessionPayload } from "@/lib/auth/session";
import { renewedExpiry, sessionDurationMs } from "@/lib/auth/session-renewal";

/**
 * Ouvre une session : ligne en base d'abord, cookie ensuite. Le jeton porte
 * l'identifiant de la ligne, que getCurrentUser relit à chaque requête.
 */
export async function openSession(userId: string) {
  const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
  const session = await prisma.session.create({
    data: { userId, expiresAt: new Date(Date.now() + sessionDurationMs), userAgent },
  });
  await createSession(userId, session.id);
}

/**
 * Prolonge la session en cours, si elle est à prolonger. getCurrentUser refait
 * d'abord tous les contrôles : révocation, compte actif, mot de passe, espace
 * suspendu. La base avant le cookie, et seulement si la session n'a pas été
 * révoquée entre-temps.
 */
export async function renewCurrentSession(): Promise<void> {
  const [user, payload] = [await getCurrentUser(), await getSessionPayload()];
  if (!user || !payload?.sid) return;
  const session = await prisma.session.findUnique({ where: { id: payload.sid }, select: { createdAt: true, expiresAt: true, impersonatorId: true } });
  const expiresAt = session ? renewedExpiry(session, user.platformAdmin) : null;
  if (!expiresAt) return;
  const { count } = await prisma.session.updateMany({ where: { id: payload.sid, revokedAt: null, expiresAt: { gt: new Date() } }, data: { expiresAt } });
  if (count === 1) await extendSession({ userId: payload.userId, sid: payload.sid, iat: payload.iat }, expiresAt);
}

/**
 * Déconnexion réelle : la session est révoquée en base avant que le cookie
 * soit effacé. Un jeton copié auparavant — sur un autre appareil, dans un
 * journal, par un tiers — cesse aussitôt de fonctionner.
 */
export async function closeCurrentSession() {
  const payload = await getSessionPayload();
  if (payload?.sid) {
    await prisma.session.updateMany({ where: { id: payload.sid, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  await deleteSession();
  return payload;
}
