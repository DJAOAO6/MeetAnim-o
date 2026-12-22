import { config } from "dotenv";
import { expect, test, type BrowserContext, type Page } from "../helpers/test";
import { neon } from "../helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Connexion prolongée quand on s'en sert (décision de Loïc, 2026-12-22) :
 * 7 jours sans visite, 30 jours au plus. Compte jetable : la session et le
 * mot de passe sont vieillis en base.
 */
const EMAIL = `session-prolongee-${Date.now()}@example.fr`;
const PASSWORD = "Session-Mot2passe!";
const DAY = 24 * 60 * 60 * 1000;
let userId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const bcrypt = (await import("bcryptjs")).default;
  const [row] = await sql`
    INSERT INTO "User" (id, email, "passwordHash", "firstName", "lastName", role, permissions, "organizationId", "passwordChangedAt", "updatedAt")
    VALUES (${`session-prolongee-${Date.now()}`}, ${EMAIL}, ${await bcrypt.hash(PASSWORD, 10)}, 'Session', 'Prolongée', 'PRACTITIONER', ARRAY[]::text[], 'org-1002-pattes', now() - interval '60 days', now())
    RETURNING id`;
  userId = row.id;
});

test.afterAll(async () => {
  await sql`DELETE FROM "Session" WHERE "userId" = ${userId}`;
  await sql`DELETE FROM "AuditLog" WHERE "userId" = ${userId} OR "entityId" = ${userId}`;
  await sql`DELETE FROM "User" WHERE id = ${userId}`;
});

async function login(page: Page) {
  await sql`DELETE FROM "Session" WHERE "userId" = ${userId}`;
  await page.goto("/login");
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard**");
}

const cookieOf = async (context: BrowserContext) => (await context.cookies()).find((cookie) => cookie.name === "animeo-session");
/** Jours restants, en base et dans le cookie. */
async function daysLeft(context: BrowserContext) {
  const [row] = await sql`SELECT "expiresAt" FROM "Session" WHERE "userId" = ${userId}`;
  return { base: (new Date(row.expiresAt as string).getTime() - Date.now()) / DAY, cookie: ((await cookieOf(context))!.expires * 1000 - Date.now()) / DAY };
}
/** Vieillit la session : ouverte il y a `age` jours, `left` jours restants. */
const age = (days: number, left: number) => sql`UPDATE "Session" SET "createdAt" = ${new Date(Date.now() - days * DAY).toISOString()}::timestamptz AT TIME ZONE 'UTC', "expiresAt" = ${new Date(Date.now() + left * DAY).toISOString()}::timestamptz AT TIME ZONE 'UTC' WHERE "userId" = ${userId}`;

test("une visite rend sept jours, sans dépasser trente jours après la connexion", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page);

  await age(3, 4);
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await expect.poll(async () => (await daysLeft(context)).base).toBeCloseTo(7, 1);
  expect((await daysLeft(context)).cookie, "le cookie suit la base").toBeCloseTo(7, 1);

  await age(28, 1);
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await expect.poll(async () => (await daysLeft(context)).base).toBeCloseTo(2, 1);
  expect((await daysLeft(context)).cookie).toBeCloseTo(2, 1);

  // Terminée : la connexion est redemandée, même avec un cookie encore bon.
  await age(30, -0.01);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  await context.close();
});

test("prolonger ne ranime ni une session révoquée, ni un jeton d’avant un changement de mot de passe", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page);
  const issued = async () => (JSON.parse(Buffer.from((await cookieOf(context))!.value.split(".")[1], "base64url").toString()) as { iat: number }).iat;
  const before = await issued();
  await age(3, 4);
  await page.waitForTimeout(1100);
  expect((await context.request.post("/api/session")).status()).toBe(204);
  expect((await daysLeft(context)).base).toBeCloseTo(7, 1);
  expect(await issued(), "la date d'émission d'origine est gardée").toBe(before);

  // Mot de passe changé une seconde après la connexion : le jeton prolongé reste éteint.
  await sql`UPDATE "User" SET "passwordChangedAt" = ${new Date((before + 1) * 1000).toISOString()}::timestamptz AT TIME ZONE 'UTC' WHERE id = ${userId}`;
  await age(3, 4);
  await context.request.post("/api/session");
  expect((await daysLeft(context)).base).toBeCloseTo(4, 1);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);

  await sql`UPDATE "User" SET "passwordChangedAt" = now() - interval '60 days' WHERE id = ${userId}`;
  await login(page);
  await age(3, 4);
  await sql`UPDATE "Session" SET "revokedAt" = now() WHERE "userId" = ${userId}`;
  await context.request.post("/api/session");
  expect((await daysLeft(context)).base).toBeCloseTo(4, 1);
  await context.close();
});
