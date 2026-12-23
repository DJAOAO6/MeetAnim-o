import { expect, test, type Page } from "./helpers/test";

/**
 * Menu du compte (bas du menu latéral) et Paramètres regroupés (décembre
 * 2026) : la carte ouvre Paramètres / Se déconnecter ; Mon compte,
 * Administration et Aide et contact sont des sections des Paramètres.
 * Captures dans test-results/compte.
 */
const shot = (name: string) => ({ path: `test-results/compte/${name}.png` });

function accountButton(page: Page) {
  return page.getByTestId("account-menu-button");
}

// Le menu du « + » reste dans la page, `inert` quand il est fermé.
const openMenu = (page: Page) => page.locator('[role="menu"]:not([inert])');

test.describe("menu du compte", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard");
  });

  test("à la souris : ouvre, se ferme à côté, avec Échap, et mène aux Paramètres", async ({ page }) => {
    const button = accountButton(page);
    await expect(button).toHaveAttribute("aria-haspopup", "menu");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    // Plus de ligne « Paramètres » séparée dans le menu latéral.
    await expect(page.getByRole("complementary", { name: "Menu" }).getByRole("link", { name: "Paramètres" })).toHaveCount(0);

    await button.click();
    const menu = openMenu(page);
    await expect(menu).toBeVisible();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(menu.getByRole("menuitem")).toHaveText(["Paramètres", "Se déconnecter"]);
    await expect(menu).toContainText("@");
    await page.screenshot(shot("menu-ouvert-1440"));

    // Clic à côté.
    await page.getByRole("heading", { level: 1 }).click();
    await expect(menu).toHaveCount(0);

    // Échap : fermé, le focus revient à la carte.
    await button.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button).toBeFocused();

    // Un nouveau clic sur la carte la referme (bascule).
    await button.click();
    await button.click();
    await expect(menu).toHaveCount(0);

    // Choisir Paramètres : la page s'ouvre et le menu se ferme.
    await button.click();
    await menu.getByRole("menuitem", { name: "Paramètres" }).click();
    await page.waitForURL("**/dashboard/parametres");
    await expect(openMenu(page)).toHaveCount(0);
  });

  test("au clavier : Entrée et Espace ouvrent, flèches entre les entrées, Échap rend le focus", async ({ page }) => {
    const button = accountButton(page);
    await button.focus();
    await page.keyboard.press("Enter");
    const items = openMenu(page).getByRole("menuitem");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(openMenu(page)).toHaveCount(0);
    await expect(button).toBeFocused();

    await page.keyboard.press(" ");
    await expect(items.first()).toBeFocused();
    // Se déconnecter demande confirmation ; on renonce.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Se déconnecter ?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("menu replié : la fenêtre s'ouvre à droite de l'avatar", async ({ page }) => {
    await page.getByRole("button", { name: "Réduire le menu" }).click();
    const aside = page.getByRole("complementary", { name: "Menu" });
    await expect.poll(async () => (await aside.boundingBox())?.width ?? 0).toBeLessThan(100);
    const button = accountButton(page);
    await expect(button).toHaveAccessibleName(/menu du compte/);
    await button.focus();
    await page.keyboard.press("Enter");
    const menu = openMenu(page);
    await expect(menu).toBeVisible();
    const [menuBox, buttonBox] = [await menu.boundingBox(), await button.boundingBox()];
    expect(menuBox!.x, "à droite de l'avatar").toBeGreaterThanOrEqual(buttonBox!.x + buttonBox!.width);
    await page.screenshot(shot("menu-replie-1440"));
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
  });
});

test.describe("Paramètres › Compte", () => {
  test("Mon compte : colonne des sections, profil, mot de passe replié, modifications annulables", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard/parametres/compte");
    const nav = page.getByRole("navigation", { name: "Sections des paramètres" });
    await expect(nav.getByRole("link", { name: /Mon compte/ })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: /Aide et contact/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Mon cabinet" })).toBeVisible();

    await expect(page.getByRole("heading", { name: "Profil" })).toBeVisible();
    await expect(page.getByLabel("E-mail")).toHaveAttribute("readonly", "");
    await expect(page.getByText(/Modifié le \d/)).toBeVisible();
    await expect(page.locator('input[name="currentPassword"]')).toHaveCount(0);
    await page.getByRole("button", { name: "Modifier" }).click();
    await expect(page.locator('input[name="currentPassword"]')).toBeVisible();

    const firstName = page.getByLabel("Prénom");
    const original = await firstName.inputValue();
    await firstName.fill(`${original}x`);
    await expect(page.getByTestId("account-dirty-status")).toHaveText("1 modification non enregistrée");
    await page.setViewportSize({ width: 1440, height: 1500 });
    await page.screenshot(shot("parametres-compte-1440"));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(firstName).toHaveValue(original);
    await expect(page.getByTestId("account-dirty-status")).toHaveText("");

    // Retour à une section du cabinet depuis la colonne.
    await nav.getByRole("link", { name: "Disponibilités" }).click();
    await page.waitForURL("**/dashboard/parametres?tab=availability");
    await expect(nav.getByRole("link", { name: "Disponibilités" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: /Aide et contact/ }).click();
    await page.waitForURL("**/dashboard/parametres/aide");
    await expect(page.getByRole("heading", { name: "Aide et contact" })).toBeVisible();
  });

  test("anciennes adresses redirigées", async ({ page }) => {
    for (const [from, to] of [["/dashboard/compte", "/dashboard/parametres/compte"], ["/dashboard/aide", "/dashboard/parametres/aide"]]) {
      await page.goto(from);
      await page.waitForURL(`**${to}`);
    }
  });

  test("téléphone : la section se choisit au-dessus du contenu", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/parametres/compte");
    const select = page.getByLabel("Section", { exact: true });
    await expect(select).toHaveValue("compte:compte");
    const [selectBox, profileBox] = [await select.boundingBox(), await page.getByRole("heading", { name: "Profil" }).boundingBox()];
    expect(selectBox!.y).toBeLessThan(profileBox!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 390, height: 1700 });
    await page.screenshot(shot("parametres-compte-390"));
    await page.setViewportSize({ width: 390, height: 844 });
    await select.selectOption("compte:aide");
    await page.waitForURL("**/dashboard/parametres/aide");
    await page.getByLabel("Section", { exact: true }).selectOption("cabinet");
    await page.waitForURL("**/dashboard/parametres?tab=cabinet");
  });
});
