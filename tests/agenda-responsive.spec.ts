import { expect, test, type Page } from "./helpers/test";

/**
 * Agenda sur tablette et téléphone (façon Google Agenda, 2026-12-21) : les
 * sept jours tiennent à l'écran sans défilement latéral, le « + » flottant
 * porte les actions, navigation jour par jour à portée de pouce, 44 px.
 */
async function pageOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

for (const width of [390, 768, 1024]) {
  test(`${width} px : les sept jours de la semaine tiennent sans défilement latéral`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Semaine", exact: true }).click();
    const layers = page.getByTestId("agenda-slot-layer");
    await expect(layers).toHaveCount(7);
    expect(await pageOverflow(page), "la page elle-même ne déborde pas").toBeLessThanOrEqual(0);

    const scroller = page.getByTestId("agenda-grid-scroller");
    expect(await scroller.evaluate((el) => el.scrollWidth - el.clientWidth), "aucun défilement latéral").toBeLessThanOrEqual(0);

    // Chaque jour est entier à l'écran, et l'en-tête aligné sur sa colonne.
    const columns = await layers.evaluateAll((cells) => cells.map((cell) => { const box = cell.getBoundingClientRect(); return { x: box.x, right: box.right, width: box.width }; }));
    for (const column of columns) {
      expect(column.x).toBeGreaterThanOrEqual(0);
      expect(column.right, "colonne entière").toBeLessThanOrEqual(width);
      expect(column.width, "une colonne où viser du doigt").toBeGreaterThanOrEqual(40);
    }
    const headings = await page.getByTestId("agenda-day-heading").evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().x));
    headings.forEach((x, index) => expect(Math.abs(x - columns[index].x), `jour ${index + 1} aligné`).toBeLessThan(6));
  });
}

for (const width of [390, 768]) {
  test(`${width} px : le « + » ouvre ses trois actions, au clavier comme au doigt`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    const trigger = page.getByRole("button", { name: /^Ajouter à l’agenda/ });
    const menu = page.getByRole("menu", { name: "Ajouter à l’agenda" });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(menu, "fermé : hors d'atteinte").toHaveAttribute("inert", "");

    await trigger.click();
    const items = menu.getByRole("menuitem");
    await expect(items).toHaveCount(3);
    await expect(items.nth(0)).toHaveAccessibleName(/^Gestion des rendez-vous/);
    await expect(items.nth(1)).toHaveAccessibleName("Bloquer un créneau");
    await expect(items.nth(2)).toHaveAccessibleName("Nouveau rendez-vous");
    await expect(items.nth(2), "la dernière action a le focus").toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(0), "on repart du début").toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger, "le focus revient au bouton").toBeFocused();

    // Un appui à côté, sur le voile, referme.
    await trigger.click();
    await expect(page.getByRole("button", { name: "Fermer le menu d’ajout" })).toBeVisible();
    await page.mouse.click(20, 400);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    await trigger.click();
    await items.nth(1).click();
    await expect(page.getByRole("dialog", { name: /Bloquer/ })).toBeVisible();
  });
}

for (const width of [390, 768]) {
  test(`${width} px : un appui sur un jour du mois ouvre cette journée`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Mois", exact: true }).click();
    const day = page.getByRole("button", { name: /^Voir le détail du .* 15 / });
    const label = (await day.getAttribute("aria-label"))!.replace("Voir le détail du ", "");
    await day.click();
    await expect(page.getByRole("region", { name: "Planning du jour" })).toBeVisible();
    const strip = page.getByTestId("agenda-day-strip");
    await expect(strip).toBeInViewport();
    await expect(strip.getByRole("button", { pressed: true })).toHaveAccessibleName(new RegExp(label, "i"));
  });
}

test("ordinateur : un jour du mois montre son détail à côté, sans quitter le mois", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Mois", exact: true }).click();
  await page.getByRole("button", { name: /^Voir le détail du .* 15 / }).click();
  await expect(page.getByRole("region", { name: "Planning du mois" })).toBeVisible();
  await expect(page.getByText("Cliquez sur un jour pour voir")).toHaveCount(0);
});

test("ordinateur : pas de « + » flottant, la pile et le bouton double restent", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: /^Ajouter à l’agenda/ })).toHaveCount(0);
  await expect(page.locator("[data-floating-actions]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Autres actions d’ajout" })).toBeVisible();
});

test("bureau : la semaine tient sans défilement latéral", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  const scroller = page.getByTestId("agenda-grid-scroller");
  expect(await scroller.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test("téléphone : vue Jour, on passe d'un jour à l'autre depuis l'en-tête", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  const strip = page.getByTestId("agenda-day-strip");
  await expect(strip).toBeVisible();
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

  const current = strip.locator("[aria-current='date']");
  const before = await current.textContent();
  await strip.getByRole("button", { name: "Jour suivant" }).click();
  await expect(current).not.toHaveText(before!);
  // La semaine en sept cases (lot 2, A08) : on revient d'un appui sur le jour.
  await strip.getByRole("button", { name: new RegExp(`^Afficher ${before!.toLowerCase()}`) }).click();
  await expect(current).toHaveText(before!);

  // Cibles tactiles : 44 px au moins.
  for (const target of [strip.getByRole("button", { name: "Jour précédent" }), strip.getByRole("button", { name: "Jour suivant" }), page.getByRole("button", { name: "Aujourd’hui" }), page.getByRole("button", { name: "Semaine", exact: true })]) {
    const box = (await target.boundingBox())!;
    expect(box.height, "cible de 44 px").toBeGreaterThanOrEqual(44);
  }
});
