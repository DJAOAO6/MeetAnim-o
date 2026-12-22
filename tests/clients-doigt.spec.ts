import { config } from "dotenv";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Clients et fiches au doigt (chantier téléphone et tablette, lot 3, maquettes
 * validées par Loïc le 2026-12-22 ; DESIGN.md §7 quater).
 */
const P = "e2e-doigt";
const ids = { one: `${P}-un`, two: `${P}-deux` };
const sql = neon(process.env.DATABASE_URL!);

async function cleanup() {
  await sql`DELETE FROM "Consultation" WHERE id LIKE ${`${P}%`}`;
  await sql`DELETE FROM "Animal" WHERE id LIKE ${`${P}%`}`;
  await sql`DELETE FROM "Client" WHERE id LIKE ${`${P}%`}`;
}
test.beforeAll(async () => {
  await cleanup();
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES
    (${ids.one}, 'Agathe', 'Aaadoigt', '06 11 22 33 44', 'agathe.doigt@example.test', 'Rouen', '1 rue du Gros-Horloge, 76000 Rouen', now()),
    (${ids.two}, 'Basile', 'Aaadoigt', '', '', '', '', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES
    (${`${P}-a1`}, ${ids.one}, 'Moka', 'Chien', 'Berger australien', '6 ans', '24 kg', '', '', '', 'Entorse', 'Dos', '', '', now())`;
  for (const [index, date] of ["2026-10-02", "2026-11-12"].entries()) {
    await sql`INSERT INTO "Consultation" (id, "animalId", date, service, mode, price, summary, status) VALUES (${`${P}-c${index}`}, ${`${P}-a1`}, ${date}::date, 'Ostéopathie canine', 'CABINET', 60, ${`Compte rendu numéro ${index + 1}`}, 'TERMINE')`;
  }
});
test.afterAll(cleanup);

const pane = (page: Page) => page.getByTestId("clients-pane");
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("téléphone : la liste, ses lignes entières, et la sélection dans « ⋯ »", async ({ page }) => {
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  await expect(page.locator(".dashboard-mobile-header")).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await page.getByLabel("Rechercher un client", { exact: true }).fill("aaadoigt");
  await expect(page.locator("[data-page-bar]")).toContainText(/^Clients2 sur \d+ clients?/);
  const row = pane(page).getByRole("listitem").filter({ hasText: "Agathe Aaadoigt" });
  await expect(row).toContainText("Moka, chien · Rouen");
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(64);
  await noOverflow(page);

  await page.getByRole("button", { name: "Plus d’actions sur les clients" }).tap();
  await page.getByRole("menuitem", { name: "Sélectionner des clients" }).tap();
  await row.tap();
  await expect(page.getByTestId("clients-selection-bar")).toContainText("1 client");
  await page.getByRole("button", { name: "Terminé" }).tap();
  await expect(page.getByTestId("clients-selection-bar")).toHaveCount(0);

  // Toute la ligne ouvre la fiche, jusqu'à son bord.
  const box = (await row.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width - 8, box.y + 8);
  await expect(page).toHaveURL(new RegExp(ids.one));
});

test("téléphone : la fiche dans l'ordre d'une visite, tout à 44 px", async ({ page }) => {
  for (const [width, height] of [[390, 844], [320, 640]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/dashboard/clients/${ids.one}`, { waitUntil: "networkidle" });
    await expect(pane(page).getByRole("listitem"), "pas de liste chargée sur téléphone").toHaveCount(0);
    const quick = page.getByTestId("client-quick-actions");
    await expect(quick.getByRole("link", { name: "Appeler" })).toHaveAttribute("href", /^tel:/);
    await expect(quick.getByRole("link", { name: "Itinéraire" })).toHaveAttribute("href", /maps\/dir/);
    const last = page.getByTestId("last-session");
    await expect(last).toContainText("12 novembre 2026");
    await expect(last).toContainText("Compte rendu numéro 2");
    const contact = page.getByTestId("client-contact-card");
    for (const link of await contact.getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const order = await Promise.all([last, page.getByRole("region", { name: "Moka", exact: true }), contact, page.getByRole("region", { name: /^Documents/ }).last(), page.getByRole("region", { name: /^Séances/ })].map(async (part) => (await part.boundingBox())!.y));
    expect(order).toEqual([...order].sort((first, second) => first - second));
    await noOverflow(page);
  }
  await page.getByRole("link", { name: "Toutes les séances (2)" }).tap();
  await expect(page.getByRole("heading", { name: /^Séances/ })).toBeInViewport();
  await page.getByRole("link", { name: "Retour aux clients" }).tap();
  await expect(page).toHaveURL(/\/dashboard\/clients$/);
});

test("fiche vide : rien de cassé, et de quoi la compléter", async ({ page }) => {
  await page.goto(`/dashboard/clients/${ids.two}`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("client-quick-actions")).toHaveCount(0);
  await expect(page.getByTestId("last-session")).toHaveCount(0);
  await page.getByRole("button", { name: "Ajouter ses coordonnées" }).tap();
  await expect(page.getByRole("dialog", { name: /Modifier/ })).toBeVisible();
});

test("tablette : la liste reste à côté de la fiche, la recherche aussi", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  await expect(page.getByTestId("clients-empty-detail")).toBeVisible();
  const search = page.getByLabel("Rechercher un client", { exact: true });
  await search.fill("aaadoigt");
  await pane(page).getByRole("link", { name: "Agathe Aaadoigt" }).tap();
  await expect(page.getByRole("heading", { name: "Agathe Aaadoigt", level: 1 })).toBeVisible();
  await expect(search).toHaveValue("aaadoigt");
  await expect(pane(page).getByRole("link", { name: "Agathe Aaadoigt" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Retour aux clients" })).toBeHidden();
  await noOverflow(page);

  await pane(page).getByRole("link", { name: "Basile Aaadoigt" }).tap();
  await expect(page.getByRole("heading", { name: "Basile Aaadoigt", level: 1 })).toBeVisible();
  // Le « + » suit la fiche ouverte, pas la liste.
  await page.getByRole("button", { name: /^Actions rapides/ }).tap();
  await expect(page.getByRole("menuitem", { name: "Rendez-vous pour Basile" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Nouveau client" })).toHaveCount(0);
  await page.goBack();
  // Un seul retour ramène à la liste.
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard\/clients$/);
  await expect(page.getByTestId("clients-empty-detail")).toBeVisible();
});

test("tablette : une fiche ouverte directement charge sa liste ; une fiche modifiée s'y met à jour", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(`/dashboard/clients/${ids.one}`, { waitUntil: "networkidle" });
  const link = pane(page).getByRole("link", { name: "Agathe Aaadoigt" });
  await expect(link).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Plus d’actions pour Agathe Aaadoigt" }).tap();
  await page.getByRole("menuitem", { name: "Modifier les coordonnées" }).tap();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Prénom").fill("Agathine");
  await dialog.getByRole("button", { name: "Enregistrer" }).tap();
  await expect(pane(page).getByRole("link", { name: "Agathine Aaadoigt" })).toBeVisible();
});
