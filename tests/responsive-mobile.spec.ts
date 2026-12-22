import { config } from "dotenv";
import { expect, test } from "./helpers/test";

config({ path: ".env.local" });

/**
 * Garde-fou responsive : aucune page principale ne doit déborder
 * horizontalement à une largeur de téléphone, la barre de navigation du bas
 * doit être atteignable, et une modale doit s'y présenter en feuille ancrée
 * en bas plutôt qu'en boîte centrée pensée pour un écran large.
 *
 * Tout tient dans une seule session : la connexion est limitée en débit côté
 * serveur (protection anti-force brute), un test par page épuiserait le quota
 * d'une exécution à l'autre.
 */
const PAGES = [
  ["tableau de bord", "/dashboard"],
  ["clients", "/dashboard/clients"],
  ["agenda", "/dashboard/agenda"],
  ["secteurs", "/dashboard/secteurs"],
  ["réglages", "/dashboard/parametres"],
] as const;

test("les pages principales tiennent dans un écran de téléphone", async ({ page }) => {
  // Session ouverte par le projet "setup" (tests/auth.setup.ts).

  for (const [label, path] of PAGES) {
    await page.goto(path);
    await page.waitForTimeout(1500);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
    // 1 px de marge : les arrondis de sous-pixel du navigateur, pas un débordement.
    expect(scrollWidth, `débordement horizontal sur « ${label} »`).toBeLessThanOrEqual(innerWidth + 1);
  }

  // Navigation du bas : présente, et chaque cible assez grande pour le pouce.
  const bottomNav = page.getByRole("navigation", { name: /mobile/i });
  await expect(bottomNav).toBeVisible();
  const navLinks = bottomNav.getByRole("link");
  for (let index = 0; index < await navLinks.count(); index += 1) {
    const box = (await navLinks.nth(index).boundingBox())!;
    expect(box.height, "cible tactile trop petite dans la barre du bas").toBeGreaterThanOrEqual(44);
  }

  // Modale : ancrée en bas de l'écran sur téléphone, bouton principal visible.
  await page.goto("/dashboard/clients");
  await page.waitForTimeout(1500);
  // « Nouveau client » est dans le « + » depuis le lot 1 du chantier téléphone et tablette.
  await page.getByRole("button", { name: /^Actions rapides/ }).click();
  await page.getByRole("menuitem", { name: "Nouveau client" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // La fenêtre glisse depuis le bas à l'ouverture : mesurer une fois l'animation finie.
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  const dialogBox = (await dialog.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(dialogBox.width, "la modale doit occuper toute la largeur sur téléphone").toBeGreaterThan(viewport.width - 2);
  expect(dialogBox.y + dialogBox.height, "la modale doit être ancrée en bas de l'écran").toBeGreaterThan(viewport.height - 2);
  await expect(page.getByRole("button", { name: /créer le client/i })).toBeInViewport();
});

test("« Plus » ouvre une feuille de grandes tuiles nommées, sans tiroir latéral", async ({ page }) => {
  // La feuille a remplacé le tiroir latéral (chantier téléphone et tablette,
  // lot 1, 2026-12-22). Un menu réduit sur grand écran n'y change rien.
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "1002pattes.sidebar.preferences",
      JSON.stringify({ sidebarBehavior: "hover", menuBehavior: "click", defaultState: "collapsed" }),
    );
  });

  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await expect(page.locator("aside.dashboard-sidebar")).toBeHidden();
  await page.getByRole("navigation", { name: "Navigation principale (mobile)" }).getByRole("button", { name: "Plus" }).click();

  const sheet = page.getByRole("dialog", { name: "Plus" });
  // Les autres pages sont là sans rien déplier, et se touchent au doigt —
  // comme le compte et la déconnexion, en bas.
  for (const control of [sheet.getByRole("link", { name: "Carte" }), sheet.getByRole("link", { name: "Paramètres" }), sheet.getByRole("link", { name: /Mon compte/ }), sheet.getByRole("button", { name: "Se déconnecter" })]) {
    await expect(control).toBeVisible();
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // Posée en bas, sans déborder. Mesurée une fois l'animation finie.
  await expect.poll(async () => { const box = (await sheet.boundingBox())!; return Math.round(box.y + box.height); }).toBe(page.viewportSize()!.height);
  await sheet.getByRole("link", { name: "Carte" }).click();
  await expect(page).toHaveURL(/\/dashboard\/carte/);
  await expect(sheet).toHaveCount(0);
});

test("les réglages de navigation ne proposent pas de survol sur un écran tactile", async ({ page }) => {
  await page.goto("/dashboard/parametres?tab=navigation", { waitUntil: "networkidle" });

  await expect(page.getByRole("heading", { name: "Comportement de la navigation" })).toBeVisible();
  // Un réglage sans effet est pire qu'un réglage absent : au doigt, le survol
  // n'existe pas, donc ces deux choix ne sont pas proposés.
  await expect(page.getByRole("group", { name: "Ouverture de la barre latérale" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Ouverture des menus" })).toHaveCount(0);
  await expect(page.getByText("Cet appareil est tactile")).toBeVisible();
});
