import { config } from "dotenv";
import { expect, test, type Page } from "./helpers/test";
import { neon } from "./helpers/sql";
import { clickMapFilter, closeMapFilters, mapFilter, openMapFilters } from "./helpers/map-filters";

config({ path: ".env.local" });

/**
 * Recherche unifiée et filtres de la carte clients — Phase 2 : barre de
 * filtres compacte (une ligne : recherche, bouton Espèce, compteur),
 * panneau Espèce multi-sélection, "À relancer" indépendant, jetons de
 * filtres actifs uniquement. Voir le prompt dédié.
 *
 * La base de dev contient de vrais clients de démonstration dont les noms,
 * espèces et statuts se recoupent largement avec le texte cherché ici
 * ("Chien", "À relancer"…) : les locators ci-dessous s'appuient sur les
 * attributs ARIA propres aux contrôles (aria-haspopup, aria-pressed) plutôt
 * que sur leur libellé texte, pour rester non ambigus face à ce bruit.
 */

const testEmail = "praticien-test@pf-osteo-animale.fr";
const testPassword = "Praticien-Test-2026!";
const testClientDogId = "tmp-filterbar-client-dog";
const testClientCatId = "tmp-filterbar-client-cat";
const testAnimalDogId = "tmp-filterbar-animal-dog";
const testAnimalCatId = "tmp-filterbar-animal-cat";
const testReminderId = "tmp-filterbar-reminder";
const dogClientLastName = "FilterBarDogE2E";
const catClientLastName = "FilterBarCatE2E";
const dogAnimalName = "FidoFilterBarE2E";
const catAnimalName = "MinouFilterBarE2E";

async function seed() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${testClientDogId}, 'Alex', ${dogClientLastName}, '0600000003', 'filterbar-dog@example.fr', 'Rouen', '1 rue Test', now())`;
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${testClientCatId}, 'Sam', ${catClientLastName}, '0600000004', 'filterbar-cat@example.fr', 'Rouen', '2 rue Test', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${testAnimalDogId}, ${testClientDogId}, ${dogAnimalName}, 'Chien', '', '', '', '', '', '', '', '', '', '', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${testAnimalCatId}, ${testClientCatId}, ${catAnimalName}, 'Chat', '', '', '', '', '', '', '', '', '', '', now())`;
  // Rappel dû pour l'animal Chien seulement : distingue le filtre "À
  // relancer" du filtre espèce dans les tests ci-dessous.
  await sql`
    INSERT INTO "Reminder" (id, "clientId", "animalId", "lastConsultation", delay, "dueDate", status, "createdAt", "updatedAt")
    VALUES (${testReminderId}, ${testClientDogId}, ${testAnimalDogId}, now() - interval '4 months', 'THREE_MONTHS', now() - interval '1 day', 'DUE', now(), now())
  `;
}

async function cleanup() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "Reminder" WHERE id = ${testReminderId}`;
  await sql`DELETE FROM "Animal" WHERE id IN (${testAnimalDogId}, ${testAnimalCatId})`;
  await sql`DELETE FROM "Client" WHERE id IN (${testClientDogId}, ${testClientCatId})`;
}

async function clearLoginRateLimit() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "RateLimitEvent" WHERE key LIKE 'login:%'`;
}

async function login(page: Page) {
  await page.goto("/login");
  await page.fill('input[type="email"]', testEmail);
  await page.fill('input[type="password"]', testPassword);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard**", { timeout: 10000 });
}

// La carte a quitté la page Tournées pour sa propre page (menu Clientèle ›
// Carte clients) lors de l'unification des tournées.
async function openMap(page: Page) {
  await page.goto("/dashboard/carte", { waitUntil: "networkidle" });
}

test.describe("Carte clients — barre de filtres compacte (Phase 2)", () => {
  test.beforeEach(async ({ page }) => {
    await cleanup();
    await seed();
    await clearLoginRateLimit();
    await login(page);
  });

  test.afterEach(async () => {
    await cleanup();
  });

  test("le panneau Filtres porte les espèces en choix multiple, et le compte du bouton suit", async ({ page }) => {
    await openMap(page);

    const filtersButton = page.getByRole("button", { name: /^Filtres/ });
    await expect(filtersButton).toHaveText("Filtres");
    await clickMapFilter(page, "Espèce", "Chien");
    await expect(await mapFilter(page, "Espèce", "Chien")).toBeChecked();
    await expect(filtersButton).toContainText("1");

    await clickMapFilter(page, "Espèce", "Chat");
    await expect(await mapFilter(page, "Espèce", "Chat")).toBeChecked();
    await expect(filtersButton).toContainText("2");
  });

  test("« À relancer seulement » est un filtre à part des espèces", async ({ page }) => {
    await openMap(page);

    const panel = await openMapFilters(page);
    await expect(panel.getByRole("group", { name: "Espèce" }).getByText("À relancer")).toHaveCount(0);

    const due = await mapFilter(page, "Relances", "À relancer seulement");
    await expect(due).not.toBeChecked();
    await clickMapFilter(page, "Relances", "À relancer seulement");
    await expect(due).toBeChecked();
    await closeMapFilters(page);

    // Seul le chien (rappel dû) reste visible dans la liste "Clients visibles".
    const clientsList = page.getByTestId("map-client-list");
    await expect(clientsList.getByText(dogAnimalName)).toBeVisible();
    await expect(clientsList.getByText(catAnimalName)).toHaveCount(0);
  });

  test("les jetons de filtres actifs n'apparaissent que si un filtre est actif, et « Tout effacer » les retire tous", async ({ page }) => {
    await openMap(page);

    const clearAllButton = page.getByRole("button", { name: "Tout effacer" });
    await expect(clearAllButton).toHaveCount(0);

    await clickMapFilter(page, "Espèce", "Chien");
    await clickMapFilter(page, "Relances", "À relancer seulement");
    await closeMapFilters(page);

    // Chaque jeton porte son libellé suivi d'une croix ("Chien ×") : pas de
    // correspondance exacte possible sur le seul libellé, mais chacun est un
    // bouton distinct dans la ligne de jetons.
    const tokensRow = clearAllButton.locator("xpath=..");
    await expect(tokensRow.getByRole("button").filter({ hasText: "Chien" })).toBeVisible();
    await expect(tokensRow.getByRole("button").filter({ hasText: "À relancer" })).toBeVisible();

    await clearAllButton.click();
    await expect(page.getByRole("button", { name: "Tout effacer" })).toHaveCount(0);
    await expect(await mapFilter(page, "Espèce", "Chien")).not.toBeChecked();
    await expect(await mapFilter(page, "Relances", "À relancer seulement")).not.toBeChecked();
    await closeMapFilters(page);

    const clientsList = page.getByTestId("map-client-list");
    await expect(clientsList.getByText(catAnimalName)).toBeVisible();
  });

  test("à 380px : recherche, Vue et Filtres sur une ligne, cibles tactiles ≥ 44px", async ({ page }) => {
    await page.setViewportSize({ width: 380, height: 900 });
    await openMap(page);

    const search = page.getByPlaceholder(/^(Rechercher un client, un animal ou un lieu|Client, animal, lieu…)$/) /* texte court sur téléphone (QA-10) */;
    const viewButton = page.getByRole("button", { name: /^Vue de la carte/ });
    const filtersButton = page.getByRole("button", { name: /^Filtres/ });
    await expect(search).toBeVisible();

    const searchBox = await search.boundingBox();
    const viewBox = await viewButton.boundingBox();
    const filtersBox = await filtersButton.boundingBox();
    expect(searchBox).not.toBeNull();
    expect(viewBox).not.toBeNull();
    expect(filtersBox).not.toBeNull();
    // Une seule ligne au-dessus de la carte : la carte garde la hauteur.
    expect(Math.abs(searchBox!.y - viewBox!.y)).toBeLessThan(4);
    expect(Math.abs(searchBox!.y - filtersBox!.y)).toBeLessThan(4);
    expect(searchBox!.width).toBeGreaterThan(150);
    expect(viewBox!.height).toBeGreaterThanOrEqual(44);
    expect(filtersBox!.height).toBeGreaterThanOrEqual(44);

    // Sur téléphone, le panneau est une feuille : ses pastilles font 44 px.
    await clickMapFilter(page, "Espèce", "Chien");
    const chip = (await mapFilter(page, "Espèce", "Chien")).locator("xpath=..");
    expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});
