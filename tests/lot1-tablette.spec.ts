import { expect, test } from "./helpers/test";
import { withSectorRight } from "./helpers/sector-right";

/**
 * Lot 1 du cahier des charges V3 (maquette validée par Loïc le 7 décembre
 * 2026) — docs/refonte-2026-12/DESIGN.md, §5 et §7.
 * A07 : sur tablette, menu en colonne de 88 px (icône + nom court), menu
 * complet par-dessus la page ; demandes de l'agenda repliées.
 * A06 : boutons flottants sans recouvrement.
 * Les captures vont dans test-results/lot1 pour la comparaison avant/après.
 */

const shot = (name: string) => ({ path: `test-results/lot1/${name}.png` });

test("A07 — tablette 820 px : colonne icône + nom, menu complet par-dessus la page", async ({ page }) => withSectorRight(async () => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });

  const menu = page.locator("aside.dashboard-sidebar");
  await expect.poll(async () => (await menu.boundingBox())?.width).toBe(88);
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  for (const name of ["Accueil", "Agenda", "Clients", "Relances", "Secteurs", "Carte"]) {
    await expect(nav.getByText(name, { exact: true }), `« ${name} » écrit sous son icône`).toBeVisible();
  }
  // Le nom complet reste annoncé.
  await expect(nav.getByRole("link", { name: /Clients et animaux/ })).toBeVisible();
  await page.screenshot(shot("accueil-820"));

  const main = page.locator("main");
  const before = (await main.boundingBox())!.x;
  expect(before, "le contenu commence après la colonne").toBeGreaterThanOrEqual(88);

  const toggle = page.getByRole("button", { name: "Déployer le menu" });
  await toggle.click();
  await expect(page.getByRole("button", { name: "Refermer le menu" })).toHaveAttribute("aria-expanded", "true");
  await expect.poll(async () => (await menu.boundingBox())?.width).toBe(260);
  expect((await main.boundingBox())!.x, "le contenu ne bouge pas").toBe(before);
  await expect(page.getByRole("button", { name: "Fermer le menu" }).last()).toBeVisible();
  await page.screenshot(shot("menu-ouvert-820"));

  await page.keyboard.press("Escape");
  await expect.poll(async () => (await menu.boundingBox())?.width).toBe(88);

  // Choisir une page referme le menu.
  await page.getByRole("button", { name: "Déployer le menu" }).click();
  await nav.getByRole("link", { name: "Agenda" }).click();
  await expect(page).toHaveURL(/\/dashboard\/agenda$/);
  // La souris quitte le menu : sinon il se déplierait au survol, à raison.
  await page.mouse.move(600, 600);
  await expect.poll(async () => (await menu.boundingBox())?.width).toBe(88);
}));

test("A07 — à 1440 px, le réglage de l'ordinateur reste maître", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await expect.poll(async () => (await page.locator("aside.dashboard-sidebar").boundingBox())?.width).toBe(260);
  await page.screenshot(shot("accueil-1440"));
});

test("A07 — agenda en tablette : demandes repliées, grille en haut", async ({ page }) => {
  for (const width of [768, 820, 1024]) {
    await page.setViewportSize({ width, height: 1180 });
    await page.goto("/dashboard/agenda?view=week", { waitUntil: "networkidle" });
    const summary = page.locator('button[aria-controls="pending-requests-list"]');
    if ((await summary.count()) === 0) continue; // aucune demande ce jour-là
    await expect(summary).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("button", { name: "Accepter" }).first()).toBeHidden();
    await page.screenshot(shot(`agenda-${width}`));
    await summary.click();
    await expect(summary).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("button", { name: /Accepter|Décaler/ }).first()).toBeVisible();
    // Pas de défilement horizontal du document.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  // À 1440 px, la liste reste dépliée comme avant.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda?view=week", { waitUntil: "networkidle" });
  await expect(page.locator('button[aria-controls="pending-requests-list"]')).toBeHidden();
});

test("A06 — boutons flottants : absents des Paramètres, effacés sous un menu", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/parametres", { waitUntil: "networkidle" });
  await expect(page.locator("[data-floating-actions]")).toHaveCount(0);

  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  const pile = page.locator("[data-floating-actions]");
  await expect(pile).toBeVisible();
  await page.getByRole("button", { name: "Autres actions d’ajout" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(pile, "un menu ouvert efface la pile").toBeHidden();
  await page.keyboard.press("Escape");
  await expect(pile).toBeVisible();
});

test.describe("au doigt", () => {
  test.use({ hasTouch: true, isMobile: false });

  // Depuis le 2026-12-22, le « + » unique remplace la pile au doigt.
  test("A06 — un seul « + », un premier appui déplie ses actions nommées", async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await expect(page.locator("[data-floating-actions]")).toBeHidden();
    const trigger = page.getByRole("button", { name: /^Actions rapides/ });
    await expect.poll(async () => (await trigger.boundingBox())?.height).toBe(60);
    await page.screenshot(shot("plus-replie-820"));

    await trigger.tap();
    await expect(page.getByRole("menu", { name: "Actions rapides" }).getByRole("menuitem", { name: "Nouveau rendez-vous" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.screenshot(shot("plus-deplie-820"));

    await page.getByRole("menuitem", { name: "Nouveau rendez-vous" }).tap();
    await expect(page.getByRole("dialog", { name: /Nouveau rendez-vous/ })).toBeVisible();
  });
});
