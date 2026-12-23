import { config } from "dotenv";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Paramètres, statistiques et carte au doigt (chantier téléphone et tablette,
 * lot 5 ; DESIGN.md §7 sexies).
 */
const sql = neon(process.env.DATABASE_URL!);
const EMAIL = "praticien-test@pf-osteo-animale.fr";

const plus = (page: Page) => page.getByRole("button", { name: /^Actions rapides/ });
/** `main` coupe ce qui dépasse : la page ne défile pas, mais le contenu serait tronqué. */
const cutElements = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll("main *")).filter((element) => {
  const box = element.getBoundingClientRect();
  if (box.width < 2 || box.right <= window.innerWidth + 1) return false;
  for (let parent = element.parentElement; parent && parent.tagName !== "MAIN"; parent = parent.parentElement) {
    if (/auto|scroll|hidden|clip/.test(getComputedStyle(parent).overflowX)) return false;
  }
  return true;
}).map((element) => `${element.tagName} ${(element.textContent ?? "").trim().slice(0, 40)}`).slice(0, 5));

test.describe("statistiques", () => {
  let permissions: string[] = [];
  let modules: string[] = [];
  test.beforeAll(async () => {
    const [row] = await sql`SELECT u.permissions, o.modules FROM "User" u JOIN "Organization" o ON o.id = u."organizationId" WHERE u.email = ${EMAIL}`;
    permissions = row.permissions;
    modules = row.modules;
    if (!permissions.includes("VIEW_FINANCES")) await sql`UPDATE "User" SET permissions = array_append(permissions, 'VIEW_FINANCES') WHERE email = ${EMAIL}`;
    if (!modules.includes("STATISTICS")) await sql`UPDATE "Organization" SET modules = array_append(modules, 'STATISTICS') WHERE id = (SELECT "organizationId" FROM "User" WHERE email = ${EMAIL})`;
  });
  test.afterAll(async () => {
    await sql`UPDATE "User" SET permissions = ${permissions} WHERE email = ${EMAIL}`;
    if (!modules.includes("STATISTICS")) await sql`UPDATE "Organization" SET modules = array_remove(modules, 'STATISTICS') WHERE id = (SELECT "organizationId" FROM "User" WHERE email = ${EMAIL})`;
  });

  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1180, 820]] as const) {
    test(`${width} px : le graphique tient en entier, rien n’est coupé ni couvert`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/dashboard/statistiques", { waitUntil: "networkidle" });
      await expect(page.locator("[data-page-bar]").getByRole("heading", { name: "Statistiques", level: 1 })).toBeVisible();
      const chart = page.getByRole("group", { name: "Chiffre d’affaires mois par mois" }).or(page.getByText("Votre activité s’affichera ici"));
      await expect(chart).toHaveCount(1);
      expect(await chart.evaluate((element) => element.parentElement!.scrollWidth - element.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
      expect(await cutElements(page)).toEqual([]);
      await expect(plus(page)).toHaveCount(0);
    });
  }

  test("sans réseau, les chiffres restent et le filtre revient", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/statistiques", { waitUntil: "networkidle" });
    const period = page.getByRole("combobox", { name: "Période" });
    const before = await period.inputValue();
    await context.setOffline(true);
    await period.selectOption("year");
    await expect(page.getByText(/Les chiffres affichés n’ont pas changé/)).toBeVisible();
    await expect(period).toHaveValue(before);
    await context.setOffline(false);
    await period.selectOption("year");
    await expect(page.getByRole("group", { name: "Dates affichées" })).toHaveText(String(new Date().getFullYear()));
    await expect(period).toHaveValue("year");
  });
});

test("paramètres : une seule barre, la section au-dessus du contenu, « Enregistrer » sur toute la largeur", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/parametres", { waitUntil: "networkidle" });
  await expect(page.locator(".dashboard-mobile-header")).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  const section = page.getByRole("combobox", { name: "Section" });
  expect((await section.boundingBox())!.y).toBeLessThan(80);
  const save = page.getByRole("button", { name: /^Enregistrer/ }).filter({ visible: true });
  expect((await save.boundingBox())!.width).toBeGreaterThan(300);

  await section.selectOption("appearance");
  await expect(page).toHaveURL(/tab=appearance/);
  await page.setViewportSize({ width: 820, height: 1180 });
  expect((await page.getByRole("button", { name: "Sombre", exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.setViewportSize({ width: 320, height: 640 });
  for (const tab of ["cabinet", "services", "availability", "reminders", "public", "booking-page", "appearance", "navigation"]) {
    await page.goto(`/dashboard/parametres?tab=${tab}`, { waitUntil: "networkidle" });
    expect(await cutElements(page), tab).toEqual([]);
  }
});

test("mon compte : cinq connexions, le reste sur demande", async ({ page }) => {
  const [user] = await sql`SELECT id FROM "User" WHERE email = ${EMAIL}`;
  try {
    for (let index = 0; index < 8; index += 1) {
      await sql`INSERT INTO "Session" (id, "userId", "expiresAt", "createdAt") VALUES (${`e2e-lot5-${index}`}, ${user.id}, now() + interval '1 day', now() - interval '1 day')`;
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/parametres/compte", { waitUntil: "networkidle" });
    const rows = page.getByRole("listitem").filter({ hasText: "Connexion le" }).filter({ visible: true });
    expect(await rows.count()).toBeLessThanOrEqual(6);
    await expect(page.getByText("Cet appareil", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /^Voir les \d+ connexions$/ }).tap();
    expect(await rows.count()).toBeGreaterThan(8);
  } finally {
    await sql`DELETE FROM "Session" WHERE id LIKE 'e2e-lot5-%'`;
  }
});

test("carte : le résumé et le « + » côte à côte au-dessus de la barre, les filtres en feuille", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/carte", { waitUntil: "networkidle" });
  await expect(page.locator("[data-page-bar]").getByRole("heading", { name: "Carte des clients" })).toBeVisible();
  const sheet = page.getByTestId("map-sheet");
  await expect(sheet).toHaveAttribute("data-snap", "compact");
  const [panel, button] = [(await sheet.boundingBox())!, (await plus(page).boundingBox())!];
  const text = await page.getByTestId("map-sheet-summary").evaluate((element) => { const range = document.createRange(); range.selectNodeContents(element); return range.getBoundingClientRect().right; });
  expect(text, "le « + » ne couvre pas le résumé").toBeLessThanOrEqual(button.x);
  const bar = await page.getByRole("navigation", { name: "Navigation principale (mobile)" }).filter({ visible: true }).boundingBox();
  expect(panel.y + panel.height, "la carte s’arrête au-dessus de la barre du bas").toBeLessThanOrEqual(bar!.y + 1);

  // Le retour du téléphone ferme la feuille des filtres, pas la page.
  await page.getByRole("button", { name: /^Filtres/ }).tap();
  const filters = page.getByRole("dialog", { name: /^Filtres/ });
  await expect(filters).toBeVisible();
  await page.goBack();
  await expect(filters).toHaveCount(0);
  await expect(page).toHaveURL(/carte/);

  await page.getByRole("button", { name: "Agrandir le panneau" }).tap();
  await expect(sheet).toHaveAttribute("data-snap", "mid");
  await expect(plus(page)).toBeHidden();
});

/** Points d'un élément recouverts par autre chose (un bouton de la carte sur le panneau, par exemple). */
const coveredBy = (page: Page, selector: string) => page.locator(selector).evaluate((element) => {
  const box = element.getBoundingClientRect();
  const found = new Set<string>();
  for (let column = 1; column < 24; column += 1) for (let row = 1; row < 24; row += 1) {
    const x = box.x + (box.width * column) / 24;
    const y = box.y + (box.height * row) / 24;
    const top = document.elementFromPoint(x, y);
    if (!top || element.contains(top) || top.closest("[data-bottom-nav], [data-floating-mobile]")) continue;
    found.add(top.closest("[aria-label]")?.getAttribute("aria-label") ?? top.className.toString().slice(0, 50));
  }
  return [...found];
});

test("carte : le panneau déplié passe au-dessus des boutons de la carte, et la recherche sous la barre du haut", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/carte", { waitUntil: "networkidle" });
  const sheet = page.getByTestId("map-sheet");
  for (const [name, snap] of [["Agrandir le panneau", "mid"], ["Agrandir le panneau", "full"]] as const) {
    await page.getByRole("button", { name }).tap();
    await expect(sheet).toHaveAttribute("data-snap", snap);
    await page.waitForTimeout(350);
    expect(await coveredBy(page, "[data-testid='map-sheet']"), snap).toEqual([]);
  }
  for (const [width, height] of [[390, 640], [820, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 60));
    await page.waitForTimeout(200);
    expect(await coveredBy(page, "[data-page-bar]"), `${width} px`).toEqual([]);
  }
});

test("changer de page : la barre de la page attendue dès le chargement, jamais l’ancien en-tête", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  // Le serveur prend son temps : l'écran d'attente reste visible.
  await page.route(/_rsc=/, async (route) => {
    if (!route.request().headers()["next-router-prefetch"]) await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const nav = page.getByRole("navigation", { name: "Navigation principale (mobile)" });
  for (const [link, title] of [["Agenda", null], ["Clients", "Clients"], ["Accueil", /^Bonjour/]] as const) {
    await nav.getByRole("link", { name: link }).tap();
    const waiting = page.getByTestId("handheld-loading");
    await expect(waiting).toBeVisible();
    await expect(page.locator(".dashboard-mobile-header"), link).toBeHidden();
    if (title) await expect(waiting.locator("[data-page-bar]")).toContainText(title);
    await expect(waiting).toHaveCount(0);
    await expect(page.locator(".dashboard-mobile-header"), link).toBeHidden();
  }
});

test("« + » : les actions apparaissent sans glisser, un texte déplacé scintille à la fin", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  const last = page.locator("#speed-dial [role='menuitem']").last();
  const position = () => last.evaluate((element) => { const box = element.getBoundingClientRect(); return [box.x, box.y]; });
  const before = await position();
  await plus(page).tap();
  await expect(page.locator("#speed-dial")).toHaveCSS("opacity", "1");
  expect(await position()).toEqual(before);
});

test("cloche au doigt : un point, pas un second nombre à côté de celui du « + »", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  const bell = page.getByRole("button", { name: /^Notifications/ }).filter({ visible: true });
  await expect(bell).toHaveCount(1);
  expect((await bell.innerText()).trim()).toBe("");
  if (/non lue/.test(await bell.getAttribute("aria-label") ?? "")) await expect(bell.getByTestId("bell-dot")).toBeVisible();
});

test("carte : le nombre de clients n’est écrit qu’une fois dans le panneau", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/carte", { waitUntil: "networkidle" });
  const sheet = page.getByTestId("map-sheet");
  await expect(sheet.getByText(/^\d+ clients?\b/)).toHaveCount(1);
  await page.getByRole("button", { name: "Agrandir le panneau" }).tap();
  await expect(sheet).toHaveAttribute("data-snap", "mid");
  await expect(sheet.getByText(/^\d+ clients?\b/)).toHaveCount(1);
  await expect(sheet.getByText(/^\d+ anima/)).toBeVisible();
});
