import { config } from "dotenv";
import { expect, test, type Page } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Phase 8.9 sur la carte : un client dont le chien vit chez lui et le cheval
 * au haras apparaît aux deux endroits ; la fiche d'un point donne l'adresse
 * de cet endroit ; un rendez-vous prend l'adresse du lieu de l'animal ; une
 * tournée préparée ne fait qu'un arrêt pour un haras partagé.
 */

const testEmail = "praticien-test@pf-osteo-animale.fr";
const testPassword = "Praticien-Test-2026!";
const PLACE = "Haras E2E Carte";
const TOUR_NAME = "Tournée E2E Lieux";

async function cleanup() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "TourStop" WHERE "tourRunId" IN (SELECT id FROM "TourRun" WHERE name = ${TOUR_NAME})`;
  await sql`DELETE FROM "TourRun" WHERE name = ${TOUR_NAME}`;
  await sql`DELETE FROM "Animal" WHERE id LIKE 'tmp-pmap-animal-%'`;
  await sql`DELETE FROM "Client" WHERE id LIKE 'tmp-pmap-client-%'`;
  await sql`DELETE FROM "AnimalPlace" WHERE id = 'tmp-pmap-place'`;
}

async function seed() {
  const sql = neon(process.env.DATABASE_URL!);
  // Zone vide de clients de démonstration (pays de Caux).
  await sql`INSERT INTO "AnimalPlace" (id, name, kind, address, "postalCode", city, latitude, longitude, "geocodePrecision", "geocodedAt", "updatedAt") VALUES ('tmp-pmap-place', ${PLACE}, 'HARAS', '1 route du Haras', '76760', 'Yerville', 49.57, 0.57, 'EXACT', now(), now())`;
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, latitude, longitude, "geocodePrecision", "updatedAt") VALUES ('tmp-pmap-client-a', 'Test', 'DeuxLieuxE2E', '0600000091', 'pmap-a@example.fr', 'Motteville', '2 rue Test', 49.55, 0.55, 'EXACT', now())`;
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES ('tmp-pmap-client-b', 'Test', 'HarasSeulE2E', '0600000092', 'pmap-b@example.fr', 'Paris', '3 rue Test', now())`;
  // Le cheval (premier par ordre alphabétique) vit au haras, le chien chez son propriétaire.
  for (const [id, clientId, name, species, placeId] of [
    ["a1", "tmp-pmap-client-a", "AlezanE2E", "Cheval", "tmp-pmap-place"],
    ["a2", "tmp-pmap-client-a", "RexE2E", "Chien", null],
    ["b1", "tmp-pmap-client-b", "BaieE2E", "Cheval", "tmp-pmap-place"],
  ] as const) {
    await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "placeId", "updatedAt") VALUES (${`tmp-pmap-animal-${id}`}, ${clientId}, ${name}, ${species}, '', '', '', '', '', '', '', '', '', '', ${placeId}, now())`;
  }
}

async function login(page: Page) {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "RateLimitEvent" WHERE key LIKE 'login:%'`;
  await page.goto("/login");
  await page.fill('input[type="email"]', testEmail);
  await page.fill('input[type="password"]', testPassword);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard**", { timeout: 10000 });
}

const row = (page: Page, lastName: string) => page.locator("[data-client-row]").filter({ hasText: lastName });
const zone = "/dashboard/carte?lieu=49.56000,0.56000&nom=Test&rayon=5";

test.describe("Lieux des animaux sur la carte", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeAll(async () => { await cleanup(); await seed(); });
  test.afterAll(cleanup);
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test("deux endroits pour un client, un lieu partagé, la fiche de chaque endroit", async ({ page }) => {
    await page.goto(zone, { waitUntil: "networkidle" });
    // Le client sans domicile localisé est placé au haras, pas « sans position ».
    await expect(row(page, "HarasSeulE2E")).toBeVisible();
    await expect(row(page, "HarasSeulE2E")).not.toContainText("Position inconnue");
    // Domicile de A : son chien.
    await expect(page.locator('.leaflet-marker-icon[title*="DeuxLieuxE2E · RexE2E"]')).toBeVisible();

    // Au haras : les chevaux de A et de B, au même endroit, regroupés.
    const haras = page.locator('.leaflet-marker-icon[title="2 clients ici — afficher le détail"]');
    await haras.click();
    const aAtPlace = page.locator(`.leaflet-marker-icon[title*="DeuxLieuxE2E · AlezanE2E · Cheval · au ${PLACE}"]`);
    await expect(aAtPlace).toBeVisible();
    await expect(page.locator(`.leaflet-marker-icon[title*="HarasSeulE2E · BaieE2E · Cheval · au ${PLACE}"]`)).toBeVisible();

    await aAtPlace.click();
    const card = page.getByRole("button", { name: "Fermer la fiche de Test DeuxLieuxE2E" }).locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");
    await expect(card).toContainText(`Au ${PLACE}, Yerville`);
    await expect(card).toContainText(`AlezanE2E · Cheval · au ${PLACE}`);
    await expect(card.getByRole("link", { name: "Itinéraire" })).toHaveAttribute("href", /destination=49\.57,0\.57/);

    // Nouveau RDV : l'adresse du lieu du cheval est préremplie.
    await card.getByRole("button", { name: "Nouveau RDV" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator('input[value="1 route du Haras"]')).toBeVisible();
    await expect(dialog.locator(`input[value="${PLACE}"]`)).toBeVisible();
  });

  test("« Voir sur la carte » : chaque animal à son endroit, rien pour un client sans position", async ({ page }) => {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES ('tmp-pmap-client-c', 'Test', 'SansPositionE2E', '0600000093', 'pmap-c@example.fr', '', '', now())`;

    // Le cheval : au haras.
    await page.goto("/dashboard/clients/tmp-pmap-client-a?animal=tmp-pmap-animal-a1", { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Voir AlezanE2E sur la carte des clients" }).click();
    await page.waitForURL("**/dashboard/carte**");
    const close = page.getByRole("button", { name: "Fermer la fiche de Test DeuxLieuxE2E" });
    await expect(close).toBeVisible();
    await expect(page.getByText(`Au ${PLACE}, Yerville`)).toBeVisible();

    // Le client : à son domicile.
    await page.goto("/dashboard/clients/tmp-pmap-client-a", { waitUntil: "networkidle" });
    await page.getByRole("region", { name: "Coordonnées" }).getByRole("link", { name: "Voir sur la carte" }).click();
    await page.waitForURL("**/dashboard/carte**");
    await expect(close).toBeVisible();
    await expect(page.getByText(`Au ${PLACE}, Yerville`)).toHaveCount(0);

    await page.goto("/dashboard/clients/tmp-pmap-client-c", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /SansPositionE2E/ }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Voir .*sur la carte/ })).toHaveCount(0);
  });

  test("depuis la fiche d'un rendez-vous du mois, la carte s'ouvre sur son client", async ({ page }) => {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`INSERT INTO "Appointment" (id, "clientId", "animalId", "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "createdAt", "updatedAt")
      VALUES ('tmp-pmap-rdv', 'tmp-pmap-client-a', 'tmp-pmap-animal-a2', 'Test DeuxLieuxE2E', 'RexE2E', 'Ostéopathie E2E', (now() AT TIME ZONE 'Europe/Paris')::date, '00:05', 30, 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now())`;
    try {
      await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Mois", exact: true }).click();
      await page.getByRole("button", { name: /^Ouvrir le rendez-vous de RexE2E/ }).click();
      await page.getByRole("dialog", { name: "Rendez-vous de RexE2E" }).getByRole("link", { name: "Voir sur la carte" }).click();
      await page.waitForURL("**/dashboard/carte**");
      await expect(page.getByRole("button", { name: "Fermer la fiche de Test DeuxLieuxE2E" })).toBeVisible();
    } finally {
      await sql`DELETE FROM "Appointment" WHERE id = 'tmp-pmap-rdv'`;
    }
  });

  test("fiche d'un rendez-vous à domicile : le plan montre l'adresse du client, pas celle d'un autre endroit", async ({ page }) => {
    const sql = neon(process.env.DATABASE_URL!);
    // Sans position enregistrée : adresse du client pour l'un, une autre pour l'autre.
    for (const [id, animal, start, location] of [["chez", "ChezLuiE2E", "00:05", "2 rue Test, 76970 Motteville"], ["ailleurs", "AilleursE2E", "00:45", "8 rue Inconnue, 76970 Motteville"]]) {
      await sql`INSERT INTO "Appointment" (id, "clientId", "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "createdAt", "updatedAt")
        VALUES (${`tmp-pmap-rdv-${id}`}, 'tmp-pmap-client-a', 'Test DeuxLieuxE2E', ${animal}, 'Ostéopathie E2E', (now() AT TIME ZONE 'Europe/Paris')::date, ${start}, 30, 'DOMICILE', ${location}, 60, 'CONFIRMED', '', now(), now())`;
    }
    try {
      await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Mois", exact: true }).click();
      for (const [animal, pins] of [["ChezLuiE2E", 1], ["AilleursE2E", 0]] as const) {
        await page.getByRole("button", { name: new RegExp(`^Ouvrir le rendez-vous de ${animal}`) }).click();
        const sheet = page.getByRole("dialog", { name: new RegExp(animal) });
        const place = sheet.getByRole("region", { name: "Lieu du rendez-vous" });
        await expect(place).toContainText("76970 Motteville");
        await expect(place.locator(".leaflet-marker-icon")).toHaveCount(pins);
        await expect(sheet.getByRole("link", { name: "Itinéraire" })).toHaveAttribute("href", /maps\/dir/);
        await expect(sheet.getByRole("button", { name: "Annuler le rendez-vous" })).toBeInViewport();
        await page.keyboard.press("Escape");
        await expect(sheet).toHaveCount(0);
      }
    } finally {
      await sql`DELETE FROM "Appointment" WHERE id LIKE 'tmp-pmap-rdv-%'`;
    }
  });
});
