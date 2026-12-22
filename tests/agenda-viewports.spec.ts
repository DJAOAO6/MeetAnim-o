import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/test";

/**
 * L'agenda sur les huit largeurs de référence, du grand écran au petit
 * téléphone : rien ne déborde, la grille reste lisible, l'en-tête des jours
 * reste collé, les actions principales sont à l'écran, et axe ne relève
 * aucune violation WCAG A/AA.
 */
const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 430, height: 932 },
  { width: 390, height: 844 },
  { width: 375, height: 667 },
];

for (const viewport of VIEWPORTS) {
  test(`agenda à ${viewport.width} px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    const phone = viewport.width < 768;
    const region = page.getByRole("region", { name: phone ? "Planning du jour" : "Planning de la semaine" });
    await expect(region, phone ? "vue Jour sur téléphone" : "vue Semaine au-delà").toBeVisible();

    // Rien ne déborde de la page.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    // Les actions principales sont entières à l'écran. « Bloquer un
    // créneau » est rangé dans un menu : celui du bouton double sur
    // ordinateur (son chevron doit être à l'écran), celui du « + » flottant
    // sous 1280 px — où la barre ne porte plus aucune action d'ajout.
    const compact = viewport.width < 1280;
    // Sous 768 px, une seule barre : l'affichage est derrière son premier bouton (lot 2 du chantier téléphone).
    const actions = phone ? [/^Actions rapides/, /^Vues et affichage de l’agenda$/] : compact ? [/^Actions rapides/, /^Affichage$/] : [/^Nouveau rendez-vous$/, /^Autres actions d’ajout$/, /^Affichage$/];
    if (phone) await expect(page.getByTestId("agenda-toolbar")).toBeHidden();
    else if (compact) {
      const toolbar = page.getByTestId("agenda-toolbar");
      await expect(toolbar).toBeVisible();
      await expect(toolbar.getByRole("button", { name: /^(Nouveau|Bloquer)/ }).filter({ visible: true })).toHaveCount(0);
    }
    for (const name of actions) {
      const button = page.getByRole("button", { name }).first();
      await button.scrollIntoViewIfNeeded();
      const box = (await button.boundingBox())!;
      expect(box.x, `${name} visible`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${name} entier`).toBeLessThanOrEqual(viewport.width);
    }

    // Colonnes lisibles ; sous 1280 px, sept jours tiennent à l'écran.
    const widths = await page.getByTestId("agenda-slot-layer").evaluateAll((layers) => layers.map((layer) => layer.getBoundingClientRect().width));
    for (const width of widths) expect(width).toBeGreaterThanOrEqual(compact ? 40 : 88);

    // L'en-tête des jours reste en haut quand la page défile.
    const header = page.getByTestId("agenda-day-header");
    await header.evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.evaluate(() => window.scrollBy(0, 300));
    await page.waitForTimeout(150);
    const top = (await header.boundingBox())!.y;
    // Collé sous la barre du haut : 64 px sur téléphone, bas de la barre
    // flottante (--topbar-bottom, 84 px) à partir de 768 px (layout L1).
    const barBottom = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.height = "var(--topbar-bottom)";
      document.body.appendChild(probe);
      const height = probe.getBoundingClientRect().height;
      probe.remove();
      return height;
    });
    const expectedTop = viewport.width >= 768 ? barBottom : 64;
    expect(top, "en-tête collé").toBeGreaterThanOrEqual(-1);
    expect(top, "en-tête collé sous la barre du haut").toBeLessThanOrEqual(expectedTop + 1);

    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((violation) => `${violation.id} (${violation.nodes.length})`)).toEqual([]);
  });
}
