import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Documents joints à la fiche d'un client (décembre 2026) : le compte rendu
 * et la facture d'une séance, ou tout autre PDF ou image.
 *
 * - depuis une séance, « + Facture » envoie le fichier aussitôt ;
 * - depuis la carte « Documents », la fenêtre précise type, animal, séance ;
 * - le serveur juge le fichier sur son contenu, pas sur son nom ;
 * - sans session, le fichier n'est pas servi ;
 * - supprimer le client garde ses documents, sous « Documents conservés »
 *   (une facture se garde 10 ans).
 */
const CLIENT_ID = "e2e-docs-client";
const ANIMAL_ID = "e2e-docs-animal";
const CONSULTATION_ID = "e2e-docs-consultation";
const PRACTITIONER_EMAIL = "praticien-test@pf-osteo-animale.fr";
let savedPermissions: string[] = [];
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

async function cleanup() {
  await sql`DELETE FROM "ClientDocument" WHERE "clientId" = ${CLIENT_ID} OR "formerClientName" = 'Denise Documents'`;
  await sql`DELETE FROM "Consultation" WHERE id = ${CONSULTATION_ID}`;
  await sql`DELETE FROM "Animal" WHERE id = ${ANIMAL_ID}`;
  await sql`DELETE FROM "AuditLog" WHERE "entityId" = ${CLIENT_ID}`;
  await sql`DELETE FROM "Client" WHERE id = ${CLIENT_ID}`;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await cleanup();
  // Les factures demandent le droit « Finances » (décision du 2026-12-07) :
  // le compte de test le reçoit le temps de ces tests.
  const [account] = await sql`SELECT permissions FROM "User" WHERE email = ${PRACTITIONER_EMAIL}`;
  savedPermissions = (account?.permissions as string[] | undefined) ?? [];
  await sql`UPDATE "User" SET permissions = ${[...new Set([...savedPermissions, "VIEW_FINANCES"])]}::text[] WHERE email = ${PRACTITIONER_EMAIL}`;
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${CLIENT_ID}, 'Denise', 'Documents', '06 11 22 33 44', 'e2e-docs@example.fr', 'Rouen', '1 rue des Papiers', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${ANIMAL_ID}, ${CLIENT_ID}, 'Paperasse', 'Chien', 'Beagle', '', '', 'Femelle', '', '', '', '', '', '', now())`;
  await sql`INSERT INTO "Consultation" (id, "animalId", date, service, mode, price, summary) VALUES (${CONSULTATION_ID}, ${ANIMAL_ID}, '2026-11-12T09:00:00.000Z', 'Séance d’ostéopathie', 'CABINET', 60, 'Bassin libéré.')`;
});

test.afterAll(async () => {
  await sql`UPDATE "User" SET permissions = ${savedPermissions}::text[] WHERE email = ${PRACTITIONER_EMAIL}`;
  await cleanup();
});

test("« + Facture » sous une séance joint le fichier aussitôt, et il s’ouvre", async ({ page }) => {
  await page.goto(`/dashboard/clients/${CLIENT_ID}`, { waitUntil: "networkidle" });
  const session = page.getByRole("listitem").filter({ hasText: "Séance d’ostéopathie" });

  const chooser = page.waitForEvent("filechooser");
  await session.getByRole("button", { name: /Joindre la facture de la séance du 12 novembre 2026/ }).click();
  await (await chooser).setFiles({ name: "facture.pdf", mimeType: "application/pdf", buffer: PDF });

  const chip = session.getByRole("link", { name: /Facture/ });
  await expect(chip).toBeVisible();
  // Une seule facture par séance : le bouton d'ajout disparaît.
  await expect(session.getByRole("button", { name: /Joindre la facture/ })).toHaveCount(0);

  const [row] = await sql`SELECT kind, "animalId", "consultationId", "mimeType", name FROM "ClientDocument" WHERE "clientId" = ${CLIENT_ID}`;
  expect(row).toMatchObject({ kind: "FACTURE", animalId: ANIMAL_ID, consultationId: CONSULTATION_ID, mimeType: "application/pdf", name: "Facture — séance du 12 novembre 2026" });

  const response = await page.request.get(new URL((await chip.getAttribute("href"))!, page.url()).toString());
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("sans le droit « Finances », la facture n’apparaît pas et ne s’ouvre pas", async ({ page }) => {
  await sql`UPDATE "User" SET permissions = ${savedPermissions.filter((permission) => permission !== "VIEW_FINANCES")}::text[] WHERE email = ${PRACTITIONER_EMAIL}`;
  try {
    const [invoice] = await sql`SELECT id FROM "ClientDocument" WHERE "clientId" = ${CLIENT_ID} AND kind = 'FACTURE'`;
    await page.goto(`/dashboard/clients/${CLIENT_ID}`, { waitUntil: "networkidle" });
    const session = page.getByRole("listitem").filter({ hasText: "Séance d’ostéopathie" });
    await expect(session.getByRole("link", { name: /Facture/ })).toHaveCount(0);
    await expect(session.getByRole("button", { name: /Joindre la facture/ })).toHaveCount(0);
    const response = await page.request.get(`/api/client-documents/${invoice.id as string}`);
    expect(response.status()).toBe(404);
  } finally {
    await sql`UPDATE "User" SET permissions = ${[...new Set([...savedPermissions, "VIEW_FINANCES"])]}::text[] WHERE email = ${PRACTITIONER_EMAIL}`;
  }
});

test("la fenêtre « Ajouter un document » range le compte rendu sous sa séance ; modifier, puis retirer", async ({ page }) => {
  await page.goto(`/dashboard/clients/${CLIENT_ID}`, { waitUntil: "networkidle" });
  const card = page.getByRole("region", { name: /Documents/ });
  await card.getByRole("button", { name: "Ajouter", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Ajouter un document" });
  await dialog.locator("#client-document-file").setInputFiles({ name: "cr_paperasse.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(dialog.getByRole("radio", { name: "Compte rendu" })).toBeChecked();
  await expect(dialog.getByLabel("Animal")).toHaveValue(ANIMAL_ID);
  await dialog.getByLabel("Séance").selectOption(CONSULTATION_ID);
  await expect(dialog.getByLabel("Nom du document")).toHaveValue("Compte rendu — séance du 12 novembre 2026");
  await dialog.getByRole("button", { name: "Ajouter le document" }).click();
  await expect(dialog).toHaveCount(0);

  const session = page.getByRole("listitem").filter({ hasText: "Séance d’ostéopathie" });
  await expect(session.getByRole("link", { name: /Compte rendu/ })).toBeVisible();
  // L'envoi reste dans la page : un formulaire soumis par le navigateur
  // rechargerait la fiche (champs dans l'adresse) et couperait l'envoi.
  await expect(page).not.toHaveURL(/client-document-kind/);
  await expect.poll(async () => (await sql`SELECT count(*)::int AS n FROM "ClientDocument" WHERE "clientId" = ${CLIENT_ID} AND kind = 'COMPTE_RENDU'`)[0].n).toBe(1);
  await expect(session.getByRole("button", { name: /Joindre le compte rendu/ })).toHaveCount(0);

  // Modifier : le nom change, le fichier reste.
  const item = card.getByRole("listitem").filter({ hasText: "Compte rendu — séance du 12 novembre 2026" });
  await item.getByRole("button", { name: /Actions pour/ }).click();
  await page.getByRole("menuitem", { name: "Modifier" }).click();
  const edit = page.getByRole("dialog", { name: "Modifier le document" });
  await edit.getByLabel("Nom du document").fill("Bilan de novembre");
  await edit.getByRole("button", { name: "Enregistrer" }).click();
  await expect(card.getByText("Bilan de novembre", { exact: true })).toBeVisible();

  // Retirer : toujours après confirmation.
  await card.getByRole("listitem").filter({ hasText: "Bilan de novembre" }).getByRole("button", { name: /Actions pour/ }).click();
  await page.getByRole("menuitem", { name: "Retirer" }).click();
  const confirm = page.getByRole("dialog", { name: "Retirer ce document ?" });
  await confirm.getByRole("button", { name: "Retirer" }).click();
  await expect(card.getByText("Bilan de novembre", { exact: true })).toHaveCount(0);
  const rows = await sql`SELECT kind FROM "ClientDocument" WHERE "clientId" = ${CLIENT_ID} ORDER BY kind`;
  expect(rows.map((row) => row.kind)).toEqual(["FACTURE"]);
  const audit = await sql`SELECT action FROM "AuditLog" WHERE "entityId" = ${CLIENT_ID} AND action::text LIKE 'CLIENT_DOCUMENT_%' ORDER BY "createdAt"`;
  expect(audit.map((row) => row.action)).toEqual(["CLIENT_DOCUMENT_ADDED", "CLIENT_DOCUMENT_ADDED", "CLIENT_DOCUMENT_UPDATED", "CLIENT_DOCUMENT_DELETED"]);
});

test("un faux PDF est refusé ; sans session, rien n’est servi", async ({ page, browser }) => {
  await page.goto(`/dashboard/clients/${CLIENT_ID}`, { waitUntil: "networkidle" });
  const refused = await page.request.post(`/api/clients/${CLIENT_ID}/documents`, {
    multipart: { kind: "FACTURE", file: { name: "facture.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html>pas un pdf</html>") } },
  });
  expect(refused.status()).toBe(415);
  const otherClient = await page.request.post(`/api/clients/${CLIENT_ID}/documents`, {
    multipart: { kind: "FACTURE", consultationId: "consultation-inexistante", file: { name: "facture.pdf", mimeType: "application/pdf", buffer: PDF } },
  });
  expect(otherClient.status()).toBe(400);

  const [document] = await sql`SELECT id FROM "ClientDocument" WHERE "clientId" = ${CLIENT_ID} LIMIT 1`;
  const anonymous = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const response = await anonymous.request.get(new URL(`/api/client-documents/${document.id}`, page.url()).toString());
  expect(response.status()).toBe(404);
  await anonymous.close();
});

test("supprimer le client garde ses documents, sous « Documents conservés »", async ({ page }) => {
  // Supprimer un client demande la permission : accordée le temps du test.
  const testEmail = "praticien-test@pf-osteo-animale.fr";
  const [user] = await sql`SELECT permissions FROM "User" WHERE email = ${testEmail}`;
  await sql`UPDATE "User" SET permissions = ARRAY['DELETE_CLIENTS', 'VIEW_FINANCES'] WHERE email = ${testEmail}`;
  try {
    await page.goto(`/dashboard/clients/${CLIENT_ID}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Plus d’actions pour Denise Documents" }).click();
    await page.getByRole("menuitem", { name: "Supprimer le client" }).click();
    const confirm = page.getByRole("dialog", { name: "Supprimer ce client ?" });
    await expect(confirm).toContainText("Ses comptes rendus et ses documents joints sont conservés.");
    await confirm.getByRole("button", { name: "Supprimer" }).click();
    await page.waitForURL(/\/dashboard\/clients$/);

    const [kept] = await sql`SELECT "clientId", "animalId", "formerClientName", "formerAnimalName", kind FROM "ClientDocument" WHERE "formerClientName" = 'Denise Documents'`;
    expect(kept).toMatchObject({ clientId: null, animalId: null, formerClientName: "Denise Documents", formerAnimalName: "Paperasse", kind: "FACTURE" });

    await page.getByRole("link", { name: /Documents conservés/ }).click();
    await page.waitForURL("**/dashboard/clients/documents-conserves");
    const item = page.getByRole("listitem").filter({ hasText: "Denise Documents" });
    await expect(item).toContainText("Facture");
    await expect(item).toContainText("Paperasse");

    await item.getByRole("button", { name: /Actions pour/ }).click();
    await page.getByRole("menuitem", { name: "Supprimer" }).click();
    await page.getByRole("dialog", { name: "Supprimer ce document ?" }).getByRole("button", { name: "Supprimer" }).click();
    await expect(item).toHaveCount(0);
    const [left] = await sql`SELECT count(*)::int AS n FROM "ClientDocument" WHERE "formerClientName" = 'Denise Documents'`;
    expect(left.n).toBe(0);
  } finally {
    await sql`UPDATE "User" SET permissions = ${user.permissions}::text[] WHERE email = ${testEmail}`;
  }
});
