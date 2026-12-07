import { randomBytes } from "node:crypto";
import { config } from "dotenv";
import { expect, test, type Page } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Éditeur de tournées interactif (carte MapLibre + timeline). Utilise une
 * date de test fixe et éloignée (2027) pour ne jamais entrer en collision
 * avec de vraies tournées créées par la praticienne pendant que ce test
 * tourne — voir cleanupTestData, appelé avant ET après.
 */

const testEmail = "praticien-test@pf-osteo-animale.fr";
const testPassword = "Praticien-Test-2026!";
const testDateId = "2027-03-16"; // mardi, sans lien avec une vraie tournée
const testOwnerLastName = "E2ETourRunTest";

async function cleanupTestData() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "TourRun" WHERE date = ${testDateId}::date AND name LIKE ${"%" + testOwnerLastName + "%"}`;
  await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE ${"%" + testOwnerLastName}`;
}

async function clearLoginRateLimit() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "RateLimitEvent" WHERE key LIKE 'login:%'`;
}

// Zod (.cuid(), voir tour-runs-actions.ts) exige un id au format CUID — un
// UUID généré par gen_random_uuid() serait rejeté par la validation, alors
// que Prisma génère toujours de vrais CUID en production. On imite ce
// format ici plutôt que d'affaiblir la validation pour ce seul test.
function fakeCuid(): string {
  return `c${randomBytes(12).toString("hex")}`;
}

async function seedAppointment(): Promise<string> {
  const sql = neon(process.env.DATABASE_URL!);
  const id = fakeCuid();
  await sql`
    INSERT INTO "Appointment" (id, "clientName", "animalName", "animalSpecies", "serviceName", date, start, duration, mode, location, "postalCode", city, latitude, longitude, price, status, notes, "createdAt", "updatedAt")
    VALUES (${id}, ${"Client " + testOwnerLastName}, 'RexE2ETourRun', 'Chien', 'Ostéopathie canine', ${testDateId}::date, '10:00', 30, 'DOMICILE', '12 rue de Test', '76000', 'Rouen', 49.4432, 1.0999, 60, 'CONFIRMED', '', now(), now())
  `;
  return id;
}

const nearbyClientLastName = "E2ENearbyClientTest";
const nearbyAnimalName = "RexNearbyClient";

async function seedNearbyClient(): Promise<{ clientId: string; animalId: string }> {
  const sql = neon(process.env.DATABASE_URL!);
  const clientId = fakeCuid();
  const animalId = fakeCuid();
  // Positionné juste à côté du cabinet réellement géocodé (jamais Rouen en
  // dur, Chantier Tournées T0.1) : la carte (vide, aucun arrêt) s'ouvre
  // désormais centrée sur le cabinet, pas sur une position fixe — ce
  // client doit donc rester visible quelle que soit l'adresse du cabinet.
  // Décalage vers le sud-ouest (jamais nord-est) : reste loin du contrôle de
  // zoom MapLibre en haut à droite de la carte, qui intercepterait sinon le
  // clic si le marqueur tombait juste dessous.
  const [cabinet] = await sql`SELECT latitude, longitude FROM "BusinessProfile" LIMIT 1`;
  const latitude = (cabinet?.latitude ?? 49.4432) - 0.005;
  const longitude = (cabinet?.longitude ?? 1.0999) - 0.005;
  // Position posée directement sur la fiche client (Client.latitude/
  // longitude, phase 3 bis) — depuis le retrait du repli par ville dans
  // getMapClients(), un client sans rendez-vous à domicile géolocalisé ni
  // position propre resterait "Position inconnue", jamais affiché ici.
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, latitude, longitude, "updatedAt") VALUES (${clientId}, 'Prénom', ${nearbyClientLastName}, '0600000000', 'nearby-client-e2e@example.fr', 'Barentin', '1 rue Test', ${latitude}, ${longitude}, now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${animalId}, ${clientId}, ${nearbyAnimalName}, 'Chien', '', '', '', '', '', '', '', '', '', '', now())`;
  return { clientId, animalId };
}

async function cleanupNearbyClient() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "Client" WHERE "lastName" = ${nearbyClientLastName}`;
}

async function login(page: Page) {
  await page.goto("/login");
  await page.fill('input[type="email"]', testEmail);
  await page.fill('input[type="password"]', testPassword);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard**", { timeout: 10000 });
}

test.describe("Éditeur de tournées interactif", () => {
  test.beforeEach(async () => {
    await clearLoginRateLimit();
    await cleanupTestData();
    await cleanupNearbyClient();
  });

  test.afterEach(async () => {
    await cleanupTestData();
    await cleanupNearbyClient();
  });

  test("créer une tournée, ajouter un rendez-vous et une adresse manuelle, persistance après rechargement", async ({ page }) => {
    await seedAppointment();
    // A02 : en version compilée, le fichier d'appui de MapLibre n'était pas
    // publié ; le fond de carte restait vide.
    const mapErrors: string[] = [];
    page.on("console", (message) => { if (message.type() === "error" && /Worker failed to load/.test(message.text())) mapErrors.push(message.text()); });
    await login(page);

    // Point d'entrée normal depuis la refonte "liste de journées datées"
    // (unification des tournées, phase 2) : "+ Nouvelle journée" sur
    // /dashboard/tournees ouvre une modale qui crée la TourRun puis navigue
    // vers ?date=... — équivalent ici à naviguer directement sur la date de
    // test. Depuis le correctif "un seul chemin de création", naviguer sur
    // une date sans TourRun ouvre automatiquement cette même modale
    // (NewTourDayModal) plutôt qu'un second formulaire dédié à l'éditeur.
    await page.goto(`/dashboard/tournees?date=${testDateId}`);

    const nameInput = page.locator("#new-tour-day-name").filter({ visible: true });
    await expect(nameInput).toBeVisible({ timeout: 10000 });
    await nameInput.fill(`Tournée ${testOwnerLastName}`);
    await page.getByRole("button", { name: "Créer la journée" }).click();

    // L'éditeur se recharge (router.refresh) avec la tournée créée.
    await expect(page.getByText(`Tournée ${testOwnerLastName}`).filter({ visible: true })).toBeVisible({ timeout: 10000 });
    await expect(page.locator(".maplibregl-canvas").first()).toBeAttached({ timeout: 10000 });
    await page.waitForTimeout(1500);
    expect(mapErrors, "le fichier d'appui de la carte se charge").toEqual([]);
    await expect(page.getByText("Le fond de carte n’a pas pu se charger.")).toHaveCount(0);

    // Ajout du rendez-vous du jour (le panneau "à placer", en arrière-plan,
    // affiche aussi ce nom — on scope à la modale pour lever l'ambiguïté).
    await page.getByRole("button", { name: "Ajouter un arrêt" }).click();
    const addStopDialog = page.locator('[role="dialog"]').first();
    await expect(addStopDialog.getByText("RexE2ETourRun")).toBeVisible({ timeout: 10000 });
    await addStopDialog.getByText("RexE2ETourRun").click();
    await addStopDialog.getByRole("button", { name: "Ajouter le rendez-vous", exact: true }).click();

    // Scopé à la timeline ("Ma tournée") : le panneau "à placer" en
    // arrière-plan peut afficher le même nom tant que le rafraîchissement
    // serveur n'a pas retiré ce rendez-vous de la liste des non-placés.
    const timelineCard = page.getByRole("heading", { name: "Ma tournée", exact: true }).locator("xpath=ancestor::*[contains(@class,'rounded-')][1]");
    await expect(timelineCard.getByText("RexE2ETourRun")).toBeVisible({ timeout: 10000 });

    // Ajout d'une adresse manuelle.
    await page.getByRole("button", { name: "Ajouter un arrêt" }).click();
    await page.getByRole("tab", { name: "Adresse manuelle" }).click();
    await page.locator("#manual-stop-label").fill("Pause déjeuner");
    await page.getByRole("button", { name: "Ajouter comme étape" }).click();

    await expect(timelineCard.getByText("Pause déjeuner")).toBeVisible({ timeout: 10000 });

    // KPI mis à jour : au moins 1 RDV compté dans l'en-tête.
    await expect(page.getByText(/1 RDV/)).toBeVisible();

    // Persistance : rechargement complet, les deux arrêts doivent réapparaître.
    await page.reload();
    await expect(timelineCard.getByText("RexE2ETourRun")).toBeVisible({ timeout: 10000 });
    await expect(timelineCard.getByText("Pause déjeuner")).toBeVisible();
  });

  // Le clic sur "Ajouter à la tournée" depuis la fiche d'un client de la
  // carte ouvre désormais un formulaire (crée un vrai rendez-vous à
  // domicile, phase 3 bis suite) — couvert par
  // tests/tour-run-add-client-appointment.spec.ts. Ce test-ci reste centré
  // sur son objet d'origine : le calque clients du secteur (masqué par
  // défaut, activable, sélection ouvrant la bonne fiche).
  test("affiche les clients à proximité sur la carte", async ({ page }) => {
    await seedNearbyClient();
    await login(page);

    await page.goto(`/dashboard/tournees?date=${testDateId}`);
    await page.locator("#new-tour-day-name").filter({ visible: true }).fill(`Tournée ${testOwnerLastName}`);
    await page.getByRole("button", { name: "Créer la journée" }).click();
    await expect(page.getByText(`Tournée ${testOwnerLastName}`).filter({ visible: true })).toBeVisible({ timeout: 10000 });

    // Calque clients désactivé par défaut.
    await expect(page.getByRole("button", { name: new RegExp(nearbyAnimalName) })).toHaveCount(0);

    await page.getByRole("button", { name: /Afficher les clients du secteur/ }).click();
    const clientMarker = page.getByRole("button", { name: new RegExp(nearbyAnimalName) });
    await expect(clientMarker).toBeVisible({ timeout: 10000 });

    await clientMarker.click();
    await expect(page.getByText(`${nearbyAnimalName} — Prénom ${nearbyClientLastName}`, { exact: true })).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Ajouter à la tournée", exact: true })).toBeVisible();
  });
});
