import { expect, test } from "./helpers/test";

/**
 * Les deux boutons flottants (nouveau rendez-vous, gestion) restent en bas à
 * droite de l'écran. Arrivé en bas d'une page, ils ne recouvrent aucun de ses
 * boutons ni liens : la page se termine par un dégagement à leur hauteur
 * (DESIGN.md §7, règle 1). Sur Paramètres, ils sont absents (règle 3) : la
 * barre d'enregistrement occupe le bas de page.
 */
for (const [width, height] of [[1440, 900], [1024, 768]] as const) {
  test(`en bas de l'accueil, rien n'est sous les boutons flottants (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    const covered = await page.evaluate(() => {
      const pile = document.querySelector("[data-floating-actions]")!.getBoundingClientRect();
      return Array.from(document.querySelectorAll<HTMLElement>("main a[href], main button"))
        .filter((element) => element.offsetParent !== null)
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.bottom > 0 && box.top < window.innerHeight && box.left < pile.right && box.right > pile.left && box.top < pile.bottom && box.bottom > pile.top;
        })
        .map((element) => element.textContent?.trim() || element.getAttribute("aria-label"));
    });
    expect(covered, "éléments sous les boutons flottants").toEqual([]);
  });

  test(`Paramètres : pas de boutons flottants (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/dashboard/parametres?tab=reminders", { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "Enregistrer les rappels" })).toBeVisible();
    await expect(page.locator("[data-floating-actions]")).toHaveCount(0);
  });
}
