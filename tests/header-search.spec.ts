import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Recherche de l'en-tête (chantier C5, phase 2) : des suggestions pendant la
 * frappe, tolérantes aux accents et aux fautes, sur ordinateur et sur mobile.
 *
 * Une fiche dédiée est créée pour l'occasion, puis supprimée.
 */
const CLIENT_ID = "e2e-header-search-client";
const ANIMAL_ID = "e2e-header-search-animal";
const APPOINTMENT_ID = "e2e-header-search-appointment";
// Demain : toujours « à venir », quelle que soit l'heure du test.
const tomorrow = new Date();
tomorrow.setDate(tomorrow.getDate() + 1);
const TOMORROW = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await sql`DELETE FROM "Appointment" WHERE id = ${APPOINTMENT_ID}`;
  await sql`DELETE FROM "Animal" WHERE id = ${ANIMAL_ID}`;
  await sql`DELETE FROM "Client" WHERE id = ${CLIENT_ID}`;
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${CLIENT_ID}, 'Hélène', 'Zéphyrin', '06 71 72 73 74', '', 'Yvetot', '', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${ANIMAL_ID}, ${CLIENT_ID}, 'Grisouille', 'Chat', '', '', '', '', '', '', '', '', '', '', now())`;
  await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientId", "animalId", "clientName", "animalName", "serviceName", mode, location, price, status, notes, "updatedAt")
    VALUES (${APPOINTMENT_ID}, ${`${TOMORROW}T00:00:00.000Z`}, '10:15', 45, ${CLIENT_ID}, ${ANIMAL_ID}, 'Hélène Zéphyrin', 'Grisouille', 'Ostéopathie féline', 'CABINET', 'Cabinet', 55, 'CONFIRMED', '', now())`;
});

test.afterAll(async () => {
  await sql`DELETE FROM "Appointment" WHERE id = ${APPOINTMENT_ID}`;
  await sql`DELETE FROM "Animal" WHERE id = ${ANIMAL_ID}`;
  await sql`DELETE FROM "Client" WHERE id = ${CLIENT_ID}`;
});

test("« helene zeph » propose la fiche avant Entrée, et la choisir l'ouvre", async ({ page }) => {
  await page.goto("/dashboard");
  const search = page.getByRole("combobox", { name: "Rechercher un client, un animal" });
  await search.fill("helene zeph");
  const suggestions = page.getByRole("listbox", { name: "Suggestions" });
  await expect(suggestions.getByRole("group", { name: "Animaux et clients" }).getByRole("option", { name: /^Hélène Zéphyrin/ })).toBeVisible();
  await expect(search).toHaveAttribute("aria-expanded", "true");

  await suggestions.getByRole("option", { name: /^Hélène Zéphyrin/ }).click();
  await page.waitForURL(`**/dashboard/clients/${CLIENT_ID}`);
  await expect(page.getByRole("heading", { name: /Hélène Zéphyrin/ }).first()).toBeVisible();
});

test("groupes : l'animal avec son prochain rendez-vous, ses rendez-vous, les actions ; voile et aide clavier", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard");
  const search = page.getByRole("combobox", { name: "Rechercher un client, un animal" });
  await search.fill("grisouille");
  const suggestions = page.getByRole("listbox", { name: "Suggestions" });
  await expect(suggestions.getByRole("group", { name: "Animaux et clients" }).getByRole("option", { name: /Grisouille/ })).toContainText("Prochain rendez-vous : demain 10h15");
  await expect(suggestions.getByRole("group", { name: "Rendez-vous" }).getByRole("option", { name: /Demain 10h15 Grisouille/ })).toContainText("Ostéopathie féline");
  await expect(suggestions.getByRole("group", { name: "Actions rapides" }).getByRole("option", { name: /Nouveau rendez-vous pour Grisouille/ })).toBeVisible();
  await expect(page.getByTestId("search-veil")).toBeVisible();
  await expect(page.getByText("naviguer")).toBeVisible();
  await page.screenshot({ path: "test-results/accueil-p2/recherche-1440.png" });

  // Le rendez-vous s'ouvre dans sa fiche.
  await suggestions.getByRole("option", { name: /Demain 10h15 Grisouille/ }).click();
  await expect(page.getByTestId("search-veil")).toHaveCount(0);
  await expect(page.getByRole("dialog").filter({ hasText: "Grisouille" }).first()).toBeVisible();
  // Chantier 8 : Échap ferme d'abord la fiche, puis la fenêtre.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Gestion des rendez-vous" })).toHaveCount(0);

  // « Nouveau rendez-vous pour » : le formulaire, animal et client déjà choisis.
  await search.fill("grisouille");
  await suggestions.getByRole("option", { name: /Nouveau rendez-vous pour Grisouille/ }).click();
  await expect(page.getByRole("dialog").filter({ hasText: "Hélène Zéphyrin" }).first()).toBeVisible();
});

test("une page par son nom : « agend » propose l'agenda ; Échap referme et retire le voile", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard");
  const search = page.getByRole("combobox", { name: "Rechercher un client, un animal" });
  await search.fill("agend");
  await expect(page.getByRole("group", { name: "Actions rapides" }).getByRole("option", { name: "Ouvrir l’agenda" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("search-veil")).toHaveCount(0);
  await expect(search).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForURL("**/dashboard/agenda");
});

test("au clavier : Ctrl+K, flèches et Entrée ; un animal mal orthographié est proposé à part", async ({ page }) => {
  await page.goto("/dashboard/agenda");
  const search = page.getByRole("combobox", { name: "Rechercher un client, un animal" });
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();

  await page.keyboard.type("grisoulle");
  const approximate = page.getByRole("group", { name: "Vous cherchiez peut-être" });
  await expect(approximate.getByRole("option", { name: /Grisouille/ })).toContainText("chat · Hélène Zéphyrin");
  await expect(page.getByRole("group", { name: "Animaux et clients" }), "pas une correspondance franche").toHaveCount(0);

  await page.keyboard.press("ArrowDown");
  await expect(search).toHaveAttribute("aria-activedescendant", /option-0$/);
  await page.keyboard.press("Enter");
  // L'animal ouvre la fiche de son propriétaire, sur cet animal.
  await page.waitForURL(`**/dashboard/clients/${CLIENT_ID}?animal=${ANIMAL_ID}`);
});

test("Entrée sans choix : la liste des clients filtrée, elle aussi tolérante", async ({ page }) => {
  await page.goto("/dashboard");
  const search = page.getByRole("combobox", { name: "Rechercher un client, un animal" });
  await search.fill("zephirin");
  await search.press("Enter");
  await page.waitForURL("**/dashboard/clients?q=zephirin");
  await expect(page.getByText("Hélène Zéphyrin").first()).toBeVisible();

  // Nouvelle recherche depuis l'en-tête, la liste déjà affichée : elle suit.
  await search.fill("zzzz introuvable");
  await search.press("Enter");
  await page.waitForURL("**/dashboard/clients?q=zzzz%20introuvable");
  await expect(page.getByText("Hélène Zéphyrin")).toHaveCount(0);
});

test("sur mobile (390 px), la loupe ouvre la même recherche en plein écran", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Rechercher un client, un animal" }).click();
  const dialog = page.getByRole("dialog", { name: "Rechercher un client, un animal" });
  const search = dialog.getByRole("combobox", { name: "Rechercher un client, un animal" });
  await expect(search).toBeFocused();
  await search.fill("helene");
  await dialog.getByRole("option", { name: /^Hélène Zéphyrin/ }).click();
  await page.waitForURL(`**/dashboard/clients/${CLIENT_ID}`);
  await expect(dialog, "refermée après le choix").toHaveCount(0);

  // Échap referme et rend le focus à la loupe (la fiche au doigt n'a plus la
  // barre du haut depuis le lot 3 du chantier téléphone : retour à l'accueil).
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Rechercher un client, un animal" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rechercher un client, un animal" })).toBeFocused();
});
