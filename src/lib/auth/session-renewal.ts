const DAY_MS = 24 * 60 * 60 * 1000;

/** Sans visite pendant ce temps, il faut se reconnecter. */
export const sessionDurationMs = 7 * DAY_MS;
/** Même utilisée chaque jour, une session s'arrête là (décision de Loïc, 2026-12-22). */
export const sessionMaxMs = 30 * DAY_MS;

type RenewableSession = { createdAt: Date; expiresAt: Date; impersonatorId: string | null };

/**
 * La nouvelle fin d'une session utilisée, ou null s'il n'y a rien à
 * prolonger. Une fois par jour au plus. Jamais une assistance, courte par
 * principe, ni un compte de plateforme, qui donne accès à tous les cabinets.
 */
export function renewedExpiry(session: RenewableSession, platformAdmin: boolean, now: Date = new Date()): Date | null {
  if (session.impersonatorId || platformAdmin || session.expiresAt <= now) return null;
  const next = Math.min(now.getTime() + sessionDurationMs, session.createdAt.getTime() + sessionMaxMs);
  const gain = next - session.expiresAt.getTime();
  // Les derniers jours, le plafond ne laisse plus gagner une journée entière : on prend ce qui reste.
  const reachesMax = next === session.createdAt.getTime() + sessionMaxMs;
  return gain >= DAY_MS || (reachesMax && gain > 0) ? new Date(next) : null;
}
