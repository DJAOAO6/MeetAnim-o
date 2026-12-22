import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { sessionDurationMs } from "@/lib/auth/session-renewal";

const sessionCookieName = "animeo-session";

const pendingTwoFactorCookieName = "animeo-2fa-pending";
const pendingTwoFactorDurationMs = 10 * 60 * 1000;

function getSecretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET n'est pas configurée.");
  return new TextEncoder().encode(secret);
}

type SessionPayload = {
  userId: string;
  /**
   * Identifiant de la ligne Session en base. Le jeton seul ne suffit plus :
   * dal.getCurrentUser vérifie que cette session existe et n'est pas
   * révoquée. Un jeton sans `sid` (émis avant) est refusé.
   */
  sid?: string;
};

type PendingTwoFactorPayload = {
  userId: string;
};

async function signPayload<T extends Record<string, unknown>>(payload: T, durationMs: number, issuedAt?: number) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(issuedAt)
    .setExpirationTime(Math.floor((Date.now() + durationMs) / 1000))
    .sign(getSecretKey());
}

async function verifyPayload<T>(token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify<T>(token, getSecretKey(), { algorithms: ["HS256"] });
    return payload;
  } catch {
    return null;
  }
}

/**
 * Pose le cookie d'une session déjà enregistrée en base. À appeler via
 * session-store.openSession, qui crée la ligne Session avant — ce fichier
 * reste sans accès à la base, parce que le proxy l'importe.
 */
export async function createSession(userId: string, sessionId: string) {
  await setSessionCookie(await signPayload<SessionPayload>({ userId, sid: sessionId }, sessionDurationMs), new Date(Date.now() + sessionDurationMs));
}

/**
 * Prolonge le cookie d'une session. La date d'émission d'origine est gardée :
 * c'est elle qui est comparée au dernier changement de mot de passe. La
 * rajeunir rendrait valable un jeton que ce changement venait d'éteindre.
 */
export async function extendSession(payload: { userId: string; sid: string; iat: number }, expiresAt: Date) {
  const token = await signPayload<SessionPayload>({ userId: payload.userId, sid: payload.sid }, expiresAt.getTime() - Date.now(), payload.iat);
  await setSessionCookie(token, expiresAt);
}

async function setSessionCookie(token: string, expires: Date) {
  const cookieStore = await cookies();
  cookieStore.set(sessionCookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    expires,
    path: "/",
  });
}

export async function deleteSession() {
  const cookieStore = await cookies();
  cookieStore.delete(sessionCookieName);
}

export async function getSessionPayload() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  return verifyPayload<SessionPayload & { iat: number }>(token);
}

export async function createPendingTwoFactorSession(userId: string) {
  const token = await signPayload<PendingTwoFactorPayload>({ userId }, pendingTwoFactorDurationMs);
  const cookieStore = await cookies();
  cookieStore.set(pendingTwoFactorCookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    expires: new Date(Date.now() + pendingTwoFactorDurationMs),
    path: "/",
  });
}

export async function getPendingTwoFactorSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(pendingTwoFactorCookieName)?.value;
  return verifyPayload<PendingTwoFactorPayload>(token);
}

export async function deletePendingTwoFactorSession() {
  const cookieStore = await cookies();
  cookieStore.delete(pendingTwoFactorCookieName);
}

export { sessionCookieName };
export async function decryptSession(token: string | undefined) {
  return verifyPayload<SessionPayload>(token);
}
