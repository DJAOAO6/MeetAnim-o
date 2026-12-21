import { config } from "dotenv";
import { expect, test, type Page } from "./helpers/test";

config({ path: ".env.local" });

/**
 * Navigation latérale rétractable. Le point sensible n'est pas la barre
 * elle-même mais ce qu'elle entraîne : quand elle se replie, le contenu doit
 * récupérer l'espace, sans bande vide, sans recouvrement et sans provoquer de
 * défilement latéral — et cela sur toutes les pages, à toutes les largeurs.
 */
// À partir de 1280 px seulement : en dessous, la tablette a sa colonne fixe
// de 88 px et pas de repli (lot 1, A07 — lot1-tablette.spec.ts).
const WIDTHS = [1920, 1440, 1280];

const PAGES = [
  ["tableau de bord", "/dashboard"],
  ["agenda", "/dashboard/agenda"],
  ["clients", "/dashboard/clients"],
  ["carte clients", "/dashboard/carte"],
  ["secteurs", "/dashboard/secteurs"],
] as const;

async function metrics(page: Page) {
  return page.evaluate(() => {
    const aside = document.querySelector("aside")!.getBoundingClientRect();
    const main = document.querySelector("main")!.getBoundingClientRect();
    window.scrollTo(9999, window.scrollY);
    const scrolled = Math.round(window.scrollX);
    window.scrollTo(0, window.scrollY);
    return {
      asideWidth: Math.round(aside.width),
      asideRight: Math.round(aside.right),
      mainLeft: Math.round(main.left),
      mainWidth: Math.round(main.width),
      // Marge entre le menu flottant et le contenu (layout L1).
      gap: parseFloat(getComputedStyle(document.body).getPropertyValue("--layout-gap")) || 0,
      scrolled,
    };
  });
}

test("le contenu récupère l'espace quand la barre se replie", async ({ page }) => {
  test.setTimeout(240_000);
  const failures: string[] = [];

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });

    for (const [label, path] of PAGES) {
      await page.goto(path, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);

      const expanded = await metrics(page);
      // La barre est posée en fixe : le contenu commence là où elle finit.
      if (expanded.mainLeft < expanded.asideRight - 1) failures.push(`${label} à ${width}px : le contenu passe sous la barre déployée`);
      if (expanded.scrolled > 1) failures.push(`${label} à ${width}px : défilement latéral, barre déployée`);

      await page.getByRole("button", { name: "Réduire le menu" }).click();
      await page.waitForTimeout(500);

      const collapsed = await metrics(page);
      if (collapsed.asideWidth > 90) failures.push(`${label} à ${width}px : la barre ne s'est pas réduite (${collapsed.asideWidth}px)`);
      // Le contenu récupère l'espace, sauf là où il est volontairement
      // plafonné pour rester lisible (max-w-[1600px] sur les très grands
      // écrans) : il s'y recentre alors dans la place disponible, ce qui se
      // vérifie par des marges gauche et droite équivalentes.
      // Le contenu commence une marge (--layout-gap) après le bord du menu flottant.
      const contentStart = collapsed.asideRight + collapsed.gap;
      const available = width - contentStart;
      const centred = Math.abs((collapsed.mainLeft - contentStart) - (width - collapsed.mainLeft - collapsed.mainWidth)) <= 2;
      const grew = collapsed.mainWidth > expanded.mainWidth;
      if (!grew && !(collapsed.mainWidth < available && centred)) {
        failures.push(`${label} à ${width}px : le contenu n'a ni élargi ni recentré (${collapsed.mainWidth}px pour ${available}px disponibles)`);
      }
      // Tolérance d'un pixel : arrondis de sous-pixel du navigateur.
      if (collapsed.mainLeft < collapsed.asideRight - 1) failures.push(`${label} à ${width}px : le contenu passe sous la barre réduite`);
      if (collapsed.scrolled > 1) failures.push(`${label} à ${width}px : défilement latéral, barre réduite`);

      // Comme à la main : survolée, la barre réduite se déplie (le bouton se
      // déplace avec elle), puis on clique le bouton à sa place. Cliquer
      // aussitôt visait l'ancienne place quand la page était lente à
      // redessiner (la carte, qui se redimensionne avec le menu).
      const expand = page.getByRole("button", { name: "Déployer le menu" });
      await expand.hover();
      await page.waitForTimeout(300);
      await expand.click();
      await page.waitForTimeout(400);
    }
  }

  expect(failures, `Problèmes :\n${failures.join("\n")}`).toEqual([]);
});

test("catégories repliables, état actif unique et navigation au clavier", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // La fiche d'un client vit sous l'adresse des clients : « Clients et
  // animaux », et lui seul, doit être marqué.
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });

  // La catégorie de la page courante est ouverte : l'élément actif ne peut
  // pas être caché dans un accordéon fermé.
  const clientele = page.getByRole("button", { name: "Clientèle", exact: true });
  await expect(clientele).toHaveAttribute("aria-expanded", "true");

  // Une seule page active dans toute la navigation.
  const current = page.locator('nav[aria-label="Navigation principale"] [aria-current="page"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveText(/Clients et animaux/);

  // Les catégories s'ouvrent et se ferment.
  const tours = page.getByRole("button", { name: "Déplacements", exact: true });
  await expect(tours).toHaveAttribute("aria-expanded", "false");
  await tours.click();
  await expect(tours).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("link", { name: "Carte des clients" })).toBeVisible();
  // Clientèle s'est refermée et Tournées est remontée : le pointeur, resté
  // en place, survolerait maintenant Suivi, qui s'ouvrirait à sa place.
  await page.mouse.move(900, 500);

  // Le choix est conservé d'une page à l'autre.
  // (Clientèle s'est refermée : une seule catégorie ouverte à la fois.)
  // Au clavier : en allant cliquer à la souris, le pointeur survolerait
  // Clientèle, qui s'ouvrirait (menus « automatiques au survol »).
  await page.getByRole("link", { name: "Accueil", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/dashboard$/);
  await expect(page.getByRole("button", { name: "Déplacements", exact: true })).toHaveAttribute("aria-expanded", "true");

  // Barre réduite : les libellés disparaissent, les noms restent accessibles.
  await page.getByRole("button", { name: "Réduire le menu" }).click();
  await page.waitForTimeout(400);
  const agendaLink = page.getByRole("link", { name: "Agenda", exact: true });
  await expect(agendaLink).toBeVisible();
  await expect(agendaLink).toHaveAttribute("title", "Agenda");
  await expect(page.getByRole("button", { name: "Clientèle" })).toHaveCount(0);

  // La préférence survit au rechargement.
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Déployer le menu" })).toBeVisible();
  await page.getByRole("button", { name: "Déployer le menu" }).click();
});
