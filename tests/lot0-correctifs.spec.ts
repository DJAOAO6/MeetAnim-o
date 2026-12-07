import { expect, test } from "./helpers/test";

/**
 * Lot 0 du cahier des charges V3 (7 décembre 2026).
 * A01 : « Bloquer un créneau » passait sous l'en-tête collant de la grille.
 * A03 : Documents et Studio retirés ; les anciennes adresses ne mènent à
 * aucune page morte, et rien n'en reste dans les menus.
 * (A02, le fond de carte des tournées : tour-run-editor.spec.ts.)
 */

test("A01 — « Bloquer un créneau » s'atteint à la souris et au clavier", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });

  // Souris : un vrai clic, sans forcer. Il échouerait si un autre élément
  // recouvrait l'entrée du menu.
  await page.getByRole("button", { name: "Autres actions d’ajout" }).click();
  await page.getByRole("menuitem", { name: "Bloquer un créneau" }).click();
  await expect(page.getByRole("dialog", { name: /Bloquer un créneau/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Clavier : ouvrir le menu, descendre à l'entrée, valider.
  await page.getByRole("button", { name: "Autres actions d’ajout" }).focus();
  await page.keyboard.press("Enter");
  const item = page.getByRole("menuitem", { name: "Bloquer un créneau" });
  await expect(item).toBeVisible();
  for (let i = 0; i < 3 && !(await item.evaluate((element) => element === document.activeElement)); i++) await page.keyboard.press("ArrowDown");
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: /Bloquer un créneau/ })).toBeVisible();
});

test("A03 — les adresses du Studio ramènent à l'accueil", async ({ page }) => {
  for (const path of ["/dashboard/documents", "/dashboard/documents/un-ancien-document"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/dashboard$/);
  }
});

test("A03 — plus de Documents dans les menus ni sur la fiche d'un animal", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await expect(page.locator('a[href="/dashboard/documents"]')).toHaveCount(0);

  await page.goto("/dashboard/clients/marie-dupont", { waitUntil: "networkidle" });
  await expect(page.getByText("Comptes rendus du Studio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Nouveau compte rendu|Créer le compte rendu/ })).toHaveCount(0);
});
