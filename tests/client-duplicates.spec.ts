import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import { neon } from "./helpers/sql";
import { openAppointmentsManager } from "./helpers/floating-actions";

/**
 * Doublons de clients (chantier 6) : avertissement pendant la saisie, refus
 * d'un e-mail déjà pris sauf « Créer quand même », fiche archivée à restaurer,
 * fusion de deux fiches par le praticien.
 */
config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);
const P = "e2e-dup-";
const LAST = "Doublontest";

async function cleanup() {
  await sql`DELETE FROM "Appointment" WHERE id LIKE ${P + "%"}`;
  await sql`DELETE FROM "Client" WHERE id LIKE ${P + "%"} OR "lastName" IN (${LAST}, 'Martin-Doublontest')`;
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

test("fusion : le praticien réunit deux fiches, rien ne se perd, l’animal en double n’en fait plus qu’un", async ({ page }) => {
  const keep = P + "marie";
  const removed = P + "marie2";
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "postalCode", "updatedAt") VALUES (${removed}, 'Marie', ${LAST}, '06 11 22 33 44', '', 'Rouen', '3 rue des Lilas', '76000', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${P + "rex"}, ${keep}, 'Rex', 'Chien', 'Labrador', '', '', '', '', '', 'Boiterie', '', '', '', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${P + "rex2"}, ${removed}, 'rex', 'Chien', '', '', '30 kg', '', '', '', 'Chute', '', '', '', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${P + "mimi"}, ${removed}, 'Mimi', 'Chat', '', '', '', '', '', '', '', '', '', '', now())`;
  await sql`INSERT INTO "Consultation" (id, "animalId", date, service, mode, price, summary) VALUES (${P + "consult"}, ${P + "rex2"}, '2026-11-12T09:00:00.000Z', 'Séance', 'CABINET', 60, 'Bassin libéré.')`;
  await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientId", "clientName", "animalId", "animalName", "serviceName", mode, location, price, status, notes, "createdAt", "updatedAt")
    VALUES (${P + "rdv"}, '2030-01-15T00:00:00.000Z', '10:00', 60, ${removed}, ${`Marie ${LAST}`}, ${P + "rex2"}, 'rex', 'Ostéopathie', 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now())`;

  // Fusionner retire une fiche : même permission que supprimer, accordée le temps du test.
  const testEmail = "praticien-test@pf-osteo-animale.fr";
  const [user] = await sql`SELECT permissions FROM "User" WHERE email = ${testEmail}`;
  await sql`UPDATE "User" SET permissions = array_append(array_remove(permissions, 'DELETE_CLIENTS'), 'DELETE_CLIENTS') WHERE email = ${testEmail}`;
  try {
    await mergeFromProfile(page, keep, removed);
  } finally {
    await sql`UPDATE "User" SET permissions = ${user.permissions}::text[] WHERE email = ${testEmail}`;
  }

  const [gone] = await sql`SELECT count(*)::int AS count FROM "Client" WHERE id = ${removed}`;
  expect(gone.count, "la fiche retirée est supprimée").toBe(0);
  const [client] = await sql`SELECT address, "postalCode", email FROM "Client" WHERE id = ${keep}`;
  expect(client, "adresse manquante complétée, e-mail gardé").toMatchObject({ address: "3 rue des Lilas", postalCode: "76000", email: "marie.doublontest@example.test" });
  const animals = await sql`SELECT id, name, weight, history FROM "Animal" WHERE "clientId" = ${keep} ORDER BY name`;
  expect(animals.map((animal) => animal.id)).toEqual([P + "mimi", P + "rex"]);
  expect(animals[1]).toMatchObject({ weight: "30 kg", history: "Boiterie\n\nChute" });
  const [consultation] = await sql`SELECT "animalId" FROM "Consultation" WHERE id = ${P + "consult"}`;
  expect(consultation.animalId, "la séance suit l’animal réuni").toBe(P + "rex");
  const [appointment] = await sql`SELECT "clientId", "animalId", status FROM "Appointment" WHERE id = ${P + "rdv"}`;
  expect(appointment, "le rendez-vous change de fiche, sans être annulé").toEqual({ clientId: keep, animalId: P + "rex", status: "CONFIRMED" });
});

test("demande en ligne au nom d’une nouvelle fiche, même e-mail qu’un client : « Rattacher » réunit les fiches", async ({ page }) => {
  const keep = P + "marie";
  const fresh = P + "request";
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${fresh}, 'Marie', 'Martin-Doublontest', '', 'marie.doublontest@example.test', '', '', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${P + "request-animal"}, ${fresh}, 'Biscotte', 'Chat', '', '', '', '', '', '', '', '', '', '', now())`;
  await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientId", "clientName", "animalId", "animalName", "serviceName", mode, location, price, status, notes, "createdAt", "updatedAt")
    VALUES (${P + "request-rdv"}, '2030-02-11T00:00:00.000Z', '09:00', 60, ${fresh}, 'Marie Martin-Doublontest', ${P + "request-animal"}, 'Biscotte', 'Ostéopathie', 'CABINET', 'Cabinet', 60, 'PENDING', '', now(), now())`;

  const testEmail = "praticien-test@pf-osteo-animale.fr";
  const [user] = await sql`SELECT permissions FROM "User" WHERE email = ${testEmail}`;
  await sql`UPDATE "User" SET permissions = array_append(array_remove(permissions, 'DELETE_CLIENTS'), 'DELETE_CLIENTS') WHERE email = ${testEmail}`;
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await openAppointmentsManager(page);
    const dialog = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
    await dialog.getByRole("searchbox", { name: /rechercher un client/i }).fill("Martin-Doublontest");
    await dialog.locator(`[data-appointment-id="${P}request-rdv"] [data-row-button]`).click();
    const notice = dialog.getByTestId("request-client-match");
    await expect(notice).toContainText(`Marie ${LAST}`);
    await expect(notice).toContainText("même e-mail");
    await notice.getByRole("button", { name: `Rattacher la demande à la fiche de Marie ${LAST}` }).click();
    await expect(notice).toHaveCount(0);
  } finally {
    await sql`UPDATE "User" SET permissions = ${user.permissions}::text[] WHERE email = ${testEmail}`;
  }

  const [appointment] = await sql`SELECT "clientId", status FROM "Appointment" WHERE id = ${P + "request-rdv"}`;
  expect(appointment, "la demande passe sur la fiche existante, toujours en attente").toEqual({ clientId: keep, status: "PENDING" });
  const [gone] = await sql`SELECT count(*)::int AS count FROM "Client" WHERE id = ${fresh}`;
  expect(gone.count, "la fiche créée par la demande est réunie").toBe(0);
  const [animal] = await sql`SELECT "clientId" FROM "Animal" WHERE id = ${P + "request-animal"}`;
  expect(animal.clientId).toBe(keep);
});

test("Doublons à vérifier : bandeau, paire écartée sur cet appareil, puis fusion depuis la liste", async ({ page }) => {
  const twin = P + "twin";
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "createdAt", "updatedAt") VALUES (${twin}, 'Marion', 'Jumelle-Doublontest', '', 'MARIE.doublontest@example.test', '', '', now(), now())`;
  const testEmail = "praticien-test@pf-osteo-animale.fr";
  const [user] = await sql`SELECT permissions FROM "User" WHERE email = ${testEmail}`;
  await sql`UPDATE "User" SET permissions = array_append(array_remove(permissions, 'DELETE_CLIENTS'), 'DELETE_CLIENTS') WHERE email = ${testEmail}`;
  try {
    await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
    await page.getByTestId("duplicates-notice").getByRole("link", { name: "Les vérifier" }).click();
    await expect(page).toHaveURL(/\/dashboard\/clients\/doublons$/);
    const pair = page.getByTestId("duplicate-pair").filter({ has: page.locator(`a[href="/dashboard/clients/${twin}"]`) });
    await expect(pair).toContainText("Même e-mail");
    await expect(pair).toContainText("Certain");

    await pair.getByRole("button", { name: "Ce sont deux clients différents" }).click();
    await expect(pair).toHaveCount(0);
    await page.reload({ waitUntil: "networkidle" });
    await expect(pair, "écartée, elle ne revient pas").toHaveCount(0);

    await page.evaluate(() => window.localStorage.removeItem("animeo-dismissed-duplicates-v1"));
    await page.reload({ waitUntil: "networkidle" });
    await pair.getByRole("button", { name: "Fusionner" }).click();
    const dialog = page.getByRole("dialog", { name: "Fusionner deux fiches" });
    // La plus ancienne est gardée par défaut.
    await expect(dialog.getByRole("radio", { checked: true })).toHaveValue(P + "marie");
    await dialog.getByRole("button", { name: "Fusionner les fiches" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(pair).toHaveCount(0);
  } finally {
    await sql`UPDATE "User" SET permissions = ${user.permissions}::text[] WHERE email = ${testEmail}`;
  }
  const [gone] = await sql`SELECT count(*)::int AS count FROM "Client" WHERE id = ${twin}`;
  expect(gone.count).toBe(0);
});

test("Doublons à vérifier : réservé à qui peut supprimer des clients", async ({ page }) => {
  const testEmail = "praticien-test@pf-osteo-animale.fr";
  const [user] = await sql`SELECT permissions FROM "User" WHERE email = ${testEmail}`;
  await sql`UPDATE "User" SET permissions = array_remove(permissions, 'DELETE_CLIENTS') WHERE email = ${testEmail}`;
  try {
    await page.goto("/dashboard/clients/doublons", { waitUntil: "networkidle" });
    await expect(page).toHaveURL(/\/dashboard\/clients$/);
    await expect(page.getByTestId("duplicates-notice")).toHaveCount(0);
  } finally {
    await sql`UPDATE "User" SET permissions = ${user.permissions}::text[] WHERE email = ${testEmail}`;
  }
});

async function mergeFromProfile(page: Page, keep: string, removed: string) {
  await page.goto(`/dashboard/clients/${removed}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: `Plus d’actions pour Marie ${LAST}` }).click();
  await page.getByRole("menuitem", { name: "Fusionner avec une autre fiche" }).click();
  const dialog = page.getByRole("dialog", { name: "Fusionner deux fiches" });
  await dialog.getByRole("button", { name: `Choisir Marie ${LAST}` }).click();

  // Par défaut on garde la fiche ouverte ; on choisit l’autre.
  await expect(dialog.getByRole("radio", { checked: true })).toHaveValue(removed);
  await dialog.locator(`input[type="radio"][value="${keep}"]`).check();
  await expect(dialog.getByTestId("merge-summary")).toContainText("passent sur la fiche");
  await dialog.getByRole("button", { name: "Fusionner les fiches" }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/clients/${keep}$`));
  await expect(dialog).toHaveCount(0);
}
