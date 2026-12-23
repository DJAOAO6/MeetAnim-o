import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Page Statistiques en trois onglets (maquette validée le 2026-12-23) :
 * période aux flèches, fin de période estimée, animaux à revoir.
 */
const sql = neon(process.env.DATABASE_URL!);
const EMAIL = "praticien-test@pf-osteo-animale.fr";
const PREFIX = "tmp-stats-onglets";
const SERVICE = "Séance E2E Onglets";
// Mars 2024 : loin de tout ce que les autres tests enregistrent.
const HELD = "2024-03-12"; // un mardi

let permissions: string[] = [];
let modules: string[] = [];

async function clean() {
  await sql`DELETE FROM "Appointment" WHERE id LIKE ${`${PREFIX}%`}`;
  await sql`DELETE FROM "Client" WHERE id LIKE ${`${PREFIX}%`}`;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const [row] = await sql`SELECT u.permissions, o.modules FROM "User" u JOIN "Organization" o ON o.id = u."organizationId" WHERE u.email = ${EMAIL}`;
  permissions = row.permissions;
  modules = row.modules;
  await sql`UPDATE "User" SET permissions = ARRAY['VIEW_FINANCES'] WHERE email = ${EMAIL}`;
  if (!modules.includes("STATISTICS")) await sql`UPDATE "Organization" SET modules = array_append(modules, 'STATISTICS') WHERE id = (SELECT "organizationId" FROM "User" WHERE email = ${EMAIL})`;
  await clean();
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${`${PREFIX}-c`}, 'Zoé', 'Onglets', '0600000000', 'onglets-e2e@example.fr', 'Yvetot', '1 rue Test', now())`;
  for (const [id, name, start] of [["a", "Réglisse", "10:00"], ["b", "Caramel", "11:00"]]) {
    await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${`${PREFIX}-${id}`}, ${`${PREFIX}-c`}, ${name}, 'Chien', 'Beagle', '', '', '', '', '', '', '', '', '', now())`;
    await sql`INSERT INTO "Appointment" (id, "clientId", "animalId", "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "createdAt", "updatedAt")
      VALUES (${`${PREFIX}-r${id}`}, ${`${PREFIX}-c`}, ${`${PREFIX}-${id}`}, 'Zoé Onglets', ${name}, ${SERVICE}, ${HELD}::date, ${start}, 45, 'CABINET', 'Cabinet', 60, 'COMPLETED', '', now(), now())`;
  }
  // Caramel a déjà son prochain rendez-vous : seule Réglisse est à revoir.
  await sql`INSERT INTO "Appointment" (id, "clientId", "animalId", "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "createdAt", "updatedAt")
    VALUES (${`${PREFIX}-next`}, ${`${PREFIX}-c`}, ${`${PREFIX}-b`}, 'Zoé Onglets', 'Caramel', ${SERVICE}, (now() + interval '400 days')::date, '10:00', 45, 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now())`;
});

test.afterAll(async () => {
  await clean();
  await sql`UPDATE "User" SET permissions = ${permissions} WHERE email = ${EMAIL}`;
  if (!modules.includes("STATISTICS")) await sql`UPDATE "Organization" SET modules = array_remove(modules, 'STATISTICS') WHERE id = (SELECT "organizationId" FROM "User" WHERE email = ${EMAIL})`;
});

test("des dates choisies : montant, durée, prix à l'heure, jour, clients et races", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/statistiques", { waitUntil: "networkidle" });
  await page.getByRole("combobox", { name: "Période" }).selectOption("custom");
  await page.getByLabel("Du", { exact: true }).fill("2024-03-01");
  await page.getByLabel("Au", { exact: true }).fill("2024-03-31");
  const row = page.getByRole("row", { name: new RegExp(SERVICE) });
  await expect(row).toContainText("45 min");
  await expect(row.getByRole("cell")).toHaveText(["2", "45 min", /^80\s€$/, /^120\s€$/]);
  await expect(page.getByText("Mardi est votre jour le plus chargé")).toBeVisible();

  await page.getByRole("tab", { name: "Clients" }).click();
  await expect(page.getByText("Yvetot")).toBeVisible();
  await page.getByRole("tab", { name: "Animaux" }).click();
  await expect(page.getByRole("button", { name: /Chien.*2 animaux/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Beagle")).toBeVisible();
});

test("les flèches changent de mois, sans aller plus loin que le mois en cours", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/statistiques", { waitUntil: "networkidle" });
  const dates = page.getByRole("group", { name: "Dates affichées" });
  const current = await dates.innerText();
  await expect(page.getByRole("button", { name: "Mois suivant" })).toBeDisabled();
  await page.getByRole("button", { name: "Mois précédent" }).click();
  await expect(dates).not.toHaveText(current);
  await page.getByRole("button", { name: "Mois suivant" }).click();
  await expect(dates).toHaveText(current);
  await expect(page.getByRole("button", { name: "Mois suivant" })).toBeDisabled();
});

test("« À revoir » : l'animal sans rendez-vous prévu, et lui seul, mène à sa fiche", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1300 });
  await page.goto("/dashboard/statistiques", { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Clients" }).click();
  await expect(page.getByRole("link", { name: /Réglisse.*Zoé Onglets/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Caramel/ })).toHaveCount(0);
  await page.screenshot({ path: "test-results/stats-a-revoir.png" });
  await page.getByRole("link", { name: /Réglisse/ }).click();
  await expect(page).toHaveURL(new RegExp(`/dashboard/clients/${PREFIX}-c`));
});
