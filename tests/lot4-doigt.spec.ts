import { config } from "dotenv";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";
import { withSectorRight } from "./helpers/sector-right";

config({ path: ".env.local" });

/**
 * Demandes, secteurs et relances au doigt (chantier téléphone et tablette,
 * lot 4 ; DESIGN.md §7 quinquies).
 */
const P = "e2e-lot4";
const sql = neon(process.env.DATABASE_URL!);

async function cleanup() {
  await sql`DELETE FROM "Reminder" WHERE id LIKE ${`${P}%`}`;
  await sql`DELETE FROM "Appointment" WHERE id LIKE ${`${P}%`}`;
  await sql`DELETE FROM "Animal" WHERE id LIKE ${`${P}%`}`;
  await sql`DELETE FROM "Client" WHERE id LIKE ${`${P}%`}`;
}
test.beforeAll(async () => {
  await cleanup();
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${P}, 'Agathe', 'Quatredoigt', '06 11 22 33 44', 'agathe.quatre@example.test', 'Rouen', '1 rue du Gros-Horloge, 76000 Rouen', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${P}, ${P}, 'Mokaquatre', 'Chien', '', '', '', '', '', '', '', '', '', '', now())`;
  await sql`INSERT INTO "Reminder" (id, "clientId", "animalId", "lastConsultation", delay, "dueDate", status, "updatedAt")
    VALUES (${P}, ${P}, ${P}, now() - interval '7 months', 'SIX_MONTHS', (now() - interval '3 days')::date, 'DUE', now())`;
});
test.afterAll(cleanup);

const plus = (page: Page) => page.getByRole("button", { name: /^Actions rapides/ });
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const height = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.height;

test("relances : la ligne entière ouvre le rappel, « Relancer » reste dessus, la sélection est dans « ⋯ »", async ({ page }) => {
  await page.goto("/dashboard/rappels?filtre=a-relancer", { waitUntil: "networkidle" });
  await expect(page.locator(".dashboard-mobile-header")).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await page.getByLabel("Rechercher un client ou un animal").fill("quatredoigt");
  const row = page.getByRole("article").filter({ hasText: "Mokaquatre" }).filter({ visible: true });
  await expect(row).toContainText("En retard de 3 jours");
  expect(await height(row)).toBeGreaterThanOrEqual(64);
  await noOverflow(page);

  await row.getByRole("button", { name: /^Voir le rappel de Mokaquatre/ }).tap();
  const sheet = page.getByRole("dialog", { name: "Rappel de Mokaquatre" });
  await expect(sheet).toContainText("6 mois");
  await expect(sheet.getByRole("button", { name: "Modifier la date" })).toBeVisible();
  // Le retour du téléphone ferme la feuille, pas la page.
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/rappels/);

  await row.getByRole("button", { name: "Relancer" }).tap();
  await expect(page.getByRole("dialog", { name: "Envoyer un rappel" })).toContainText("agathe.quatre@example.test");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Plus d’actions sur les relances" }).tap();
  await page.getByRole("menuitem", { name: "Sélectionner des rappels" }).tap();
  await row.getByRole("button", { name: /^Ajouter le rappel/ }).tap();
  await expect(page.getByTestId("reminders-selection-bar")).toContainText("1 rappel");
  await expect(row.getByRole("checkbox")).toBeChecked();
  await page.getByRole("button", { name: "Terminé" }).tap();
  await expect(page.getByTestId("reminders-selection-bar")).toHaveCount(0);
});

test("demandes : la fiche s'ouvre, le retour du téléphone ramène à la liste, puis ferme", async ({ page }) => {
  const [slot] = await sql`SELECT id FROM "Appointment" WHERE status IN ('CONFIRMED', 'PENDING') AND date >= now()::date ORDER BY date LIMIT 1`;
  test.skip(!slot, "aucun rendez-vous à venir dans la base de test");
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  await plus(page).tap();
  await page.getByRole("menuitem", { name: /^Gestion/ }).tap();
  const dialog = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
  // « Nouveau rendez-vous » est dans le « + », pas une seconde fois ici.
  await expect(dialog.getByRole("button", { name: "Nouveau rendez-vous" })).toHaveCount(0);
  await dialog.locator("[data-row-button]").first().tap();
  await expect(dialog.locator("aside")).toBeVisible();
  await page.goBack();
  await expect(dialog.locator("aside")).toHaveCount(0);
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Filtres" }).tap();
  await page.getByRole("dialog", { name: "Filtres et tri" }).getByText("Domicile", { exact: true }).tap();
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Filtres et tri" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /Filtres.*1 actif/ })).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/clients/);
});

test("demandes sur tablette : la liste et la fiche côte à côte", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await plus(page).tap();
  await page.getByRole("menuitem", { name: /^Gestion/ }).tap();
  const dialog = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
  const first = dialog.locator("[data-row-button]").first();
  await first.tap();
  await expect(dialog.locator("aside")).toBeVisible();
  await expect(first).toBeVisible();
  await expect(dialog.locator("aside").getByRole("button", { name: "Retour à la liste" })).toBeHidden();
  await dialog.locator("aside").getByRole("button", { name: "Fermer" }).tap();
  await expect(dialog.locator("aside")).toHaveCount(0);
});

test("secteurs : carte ou liste au téléphone, les deux ensemble sur tablette, rien sous le « + »", async ({ page }) => {
  await withSectorRight(async () => {
    await page.goto("/dashboard/secteurs", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const map = page.locator(".leaflet-container");
    await expect(map).toHaveCount(0);
    await page.getByRole("button", { name: "Voir la carte" }).tap();
    await expect(map).toBeVisible();
    const box = (await map.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual((await plus(page).boundingBox())!.y);
    await noOverflow(page);
    await page.getByRole("button", { name: "Voir la liste" }).tap();
    await expect(map).toHaveCount(0);

    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(map).toBeVisible();
    await expect(page.getByRole("tabpanel")).toBeVisible();
    await expect(page.getByRole("button", { name: "Voir la carte" })).toBeHidden();
    await noOverflow(page);
  });
});
