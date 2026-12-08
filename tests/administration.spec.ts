import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

/**
 * Administration refaite (A30, maquettes validées le 2026-12-08) : comptes
 * lisibles sur ordinateur et téléphone, « Gérer » dans un panneau, journal
 * filtré et lisible. Un titulaire et un membre créés pour le test.
 * Captures dans test-results/administration.
 */
config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);
const ADMIN_ID = "e2e-admin-titulaire";
const ADMIN_EMAIL = "e2e-admin-titulaire@example.test";
const MEMBER_ID = "e2e-admin-membre";
const PASSWORD = "Titulaire-E2E-2026!";
const shot = (name: string) => ({ path: `test-results/administration/${name}.png` });

test.describe.configure({ mode: "serial" });

async function cleanup() {
  await sql`DELETE FROM "AuditLog" WHERE "userId" IN (${ADMIN_ID}, ${MEMBER_ID}) OR "entityId" IN (${ADMIN_ID}, ${MEMBER_ID})`;
  await sql`DELETE FROM "Session" WHERE "userId" IN (${ADMIN_ID}, ${MEMBER_ID})`;
  await sql`DELETE FROM "User" WHERE id IN (${ADMIN_ID}, ${MEMBER_ID})`;
}

test.beforeAll(async () => {
  await cleanup();
  const bcrypt = (await import("bcryptjs")).default;
  await sql`INSERT INTO "User" (id, email, "passwordHash", "firstName", "lastName", role, permissions, "updatedAt")
    VALUES (${ADMIN_ID}, ${ADMIN_EMAIL}, ${await bcrypt.hash(PASSWORD, 10)}, 'Claire', 'Titulaire', 'ADMIN', ARRAY[]::text[], now())`;
  await sql`INSERT INTO "User" (id, email, "passwordHash", "firstName", "lastName", role, permissions, "updatedAt")
    VALUES (${MEMBER_ID}, 'e2e-admin-membre@example.test', 'x', 'Nadia', 'Membre', 'SECRETARY', ARRAY[]::text[], now())`;
});

test.afterAll(cleanup);

async function login(page: import("@playwright/test").Page) {
  await sql`DELETE FROM "RateLimitEvent" WHERE key LIKE 'login:%'`;
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', ADMIN_EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await expect(page.locator('input[type="email"]')).toHaveValue(ADMIN_EMAIL);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard**", { timeout: 15000 });
  await page.goto("/dashboard/parametres/administration", { waitUntil: "networkidle" });
}

test("ordinateur : le tableau tient dans la page, « Gérer » ouvre le compte et enregistre", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);

  const table = page.locator("table");
  await expect(table).toBeVisible();
  const overflow = await table.evaluate((element) => element.scrollWidth - element.parentElement!.clientWidth);
  expect(overflow, "pas de défilement de côté").toBeLessThanOrEqual(1);
  const row = page.getByTestId("team-row").filter({ hasText: "Nadia Membre" });
  await expect(row).toContainText("Secrétariat");
  await expect(row).toContainText("Désactivée");
  await page.screenshot(shot("comptes-1440"));

  await row.getByRole("button", { name: "Gérer le compte de Nadia Membre" }).click();
  const panel = page.getByRole("dialog", { name: "Nadia Membre" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
  await panel.getByLabel("Voir les statistiques financières").check();
  await panel.getByRole("switch", { name: "Double authentification par e-mail de Nadia Membre" }).click();
  await page.screenshot(shot("compte-panneau-1440"));
  await panel.getByRole("button", { name: "Enregistrer" }).click();
  await expect(panel).toBeHidden();
  await expect.poll(async () => (await sql`SELECT permissions, "twoFactorEnabled" FROM "User" WHERE id = ${MEMBER_ID}`)[0]).toEqual({ permissions: ["VIEW_FINANCES"], twoFactorEnabled: true });

  // Son propre compte ne se désactive ni ne se supprime.
  await page.getByRole("button", { name: "Gérer le compte de Claire Titulaire" }).click();
  await expect(page.getByRole("dialog")).toContainText("C’est votre compte");
  await expect(page.getByRole("dialog").getByRole("button", { name: /Supprimer/ })).toHaveCount(0);
});

test("journal : filtres et détail lisible", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.getByRole("tab", { name: "Journal d'audit" }).click();

  const change = page.getByTestId("audit-event").filter({ hasText: "Nadia Membre : permissions : voir les statistiques financières" });
  await expect(change.first()).toBeVisible();
  // Plus de codes techniques (SETTINGS_UPDATE…) ni d'identifiants.
  await expect(page.getByTestId("audit-event").filter({ hasText: /\b[A-Z]{3,}_[A-Z_]{3,}\b|e2e-admin-membre/ })).toHaveCount(0);
  await page.screenshot(shot("journal-1440"));

  await page.getByRole("combobox", { name: /^Type/ }).selectOption("access");
  const events = page.getByTestId("audit-event");
  await expect(events.first()).toBeVisible();
  for (const text of await events.allTextContents()) expect(text).toMatch(/Connexion|connexion|Déconnexion|mot de passe|Code de vérification|Vérification/);
});

test("téléphone : la liste des comptes, puis le compte en plein écran", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await expect(page.locator("table")).toBeHidden();
  const member = page.getByRole("button", { name: "Gérer le compte de Nadia Membre" });
  await expect(member).toContainText("Secrétariat");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot(shot("comptes-390"));
  await member.click();
  const panel = page.getByRole("dialog", { name: "Nadia Membre" });
  await expect(panel).toBeVisible();
  expect((await panel.boundingBox())!.width).toBeGreaterThanOrEqual(388);
  await page.screenshot(shot("compte-390"));
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Journal d'audit" }).click();
  await expect(page.getByTestId("audit-event").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot(shot("journal-390"));
});
