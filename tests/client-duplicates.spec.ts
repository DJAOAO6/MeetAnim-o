import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import { neon } from "./helpers/sql";

/**
 * Doublons de clients (chantier 6) : avertissement pendant la saisie, refus
 * d'un e-mail déjà pris sauf « Créer quand même », fiche archivée à restaurer.
 */
config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);
const P = "e2e-dup-";
const LAST = "Doublontest";

async function cleanup() {
  await sql`DELETE FROM "Client" WHERE id LIKE ${P + "%"} OR "lastName" = ${LAST}`;
}

test.describe.configure({ mode: "serial" });
test.beforeEach(async () => {
  await cleanup();
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${P + "marie"}, 'Marie', ${LAST}, '06 11 22 33 44', 'marie.doublontest@example.test', 'Rouen', '', now())`;
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "archivedAt", "updatedAt") VALUES (${P + "paul"}, 'Paul', ${LAST}, '', 'paul.doublontest@example.test', 'Caen', '', now(), now())`;
});
test.afterAll(cleanup);

async function openNewClient(page: Page) {
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nouveau client" }).click();
  return page.getByRole("dialog", { name: "Nouveau client" });
}

test("même nom : « existe peut-être déjà » ; même e-mail : refus, puis « Créer quand même »", async ({ page }) => {
  const dialog = await openNewClient(page);
  await dialog.getByLabel("Prénom").fill("marie");
  await dialog.getByLabel("Nom", { exact: true }).fill("Doublon-test");
  const notice = dialog.getByTestId("similar-clients");
  await expect(notice).toContainText("Ce client existe peut-être déjà");
  await expect(notice).toContainText(`Marie ${LAST}`);

  await dialog.getByLabel("Email").fill(" Marie.Doublontest@Example.test ");
  await expect(notice).toContainText("Ce client existe déjà");

  await dialog.getByRole("button", { name: "Enregistrer sans animal" }).click();
  const refusal = dialog.getByRole("alert");
  await expect(refusal).toContainText("même e-mail");
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM "Client" WHERE "lastName" IN (${LAST}, 'Doublon-test')`;
  expect(count, "rien n'est créé sans confirmation").toBe(2);

  await refusal.getByRole("button", { name: "Créer quand même" }).click();
  await expect(dialog).toHaveCount(0, { timeout: 10000 });
  const [{ after }] = await sql`SELECT count(*)::int AS after FROM "Client" WHERE "lastName" IN (${LAST}, 'Doublon-test')`;
  expect(after).toBe(3);
  await sql`DELETE FROM "Client" WHERE "lastName" = 'Doublon-test'`;
});

test("fiche archivée : « Restaurer et ouvrir » la ramène sans créer de doublon", async ({ page }) => {
  const dialog = await openNewClient(page);
  await dialog.getByLabel("Email").fill("paul.doublontest@example.test");
  const notice = dialog.getByTestId("similar-clients");
  await expect(notice).toContainText("fiche archivée");
  await notice.getByRole("button", { name: "Restaurer et ouvrir" }).click();
  await page.waitForURL(`**/dashboard/clients/${P}paul`);
  const [{ archivedAt }] = await sql`SELECT "archivedAt" FROM "Client" WHERE id = ${P + "paul"}`;
  expect(archivedAt).toBeNull();
});

test("autre personne du foyer (même téléphone, autre nom) : aucun avertissement", async ({ page }) => {
  const dialog = await openNewClient(page);
  await dialog.getByLabel("Prénom").fill("Jean");
  await dialog.getByLabel("Nom", { exact: true }).fill("Autrenomtest");
  await dialog.getByLabel("Téléphone").fill("+33 6 11 22 33 44");
  await page.waitForTimeout(1200);
  await expect(dialog.getByTestId("similar-clients")).toHaveCount(0);
});
