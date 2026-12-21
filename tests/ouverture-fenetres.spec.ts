import { expect, test, type Page } from "./helpers/test";

/**
 * « Nouveau rendez-vous » et « Gestion des rendez-vous » s'ouvrent et se
 * ferment à leur place : ni saut, ni changement de taille, d'où qu'on vienne
 * (retour de Loïc, 2026-12-21).
 */
// Avec une vraie barre de défilement : c'est elle qui faisait sauter la fenêtre.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

async function record(page: Page) {
  await page.evaluate(() => {
    const target = window as unknown as { boxes: string[]; recording: boolean };
    target.boxes = [];
    target.recording = true;
    const frame = () => {
      const dialog = document.querySelector('[role="dialog"]');
      if (dialog) {
        const box = dialog.getBoundingClientRect();
        target.boxes.push([box.x, box.y, box.width, box.height].map(Math.round).join(" "));
      }
      if (target.recording) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

async function recorded(page: Page) {
  return page.evaluate(() => {
    const target = window as unknown as { boxes: string[]; recording: boolean };
    target.recording = false;
    return [...new Set(target.boxes)];
  });
}

const WAYS = [
  { name: "bouton flottant Nouveau rendez-vous", path: "/dashboard/clients", floating: true, button: /^Nouveau rendez-vous$/ },
  { name: "bouton flottant Gestion des rendez-vous", path: "/dashboard/clients", floating: true, button: /^Gestion des rendez-vous/ },
  { name: "bouton de l’accueil", path: "/dashboard", floating: false, button: /^Nouveau rendez-vous$/ },
  { name: "bouton de l’agenda", path: "/dashboard/agenda", floating: false, button: /^Nouveau rendez-vous$/ },
];

for (const way of WAYS) {
  test(`la fenêtre ne bouge pas en s’ouvrant ni en se fermant : ${way.name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(way.path, { waitUntil: "networkidle" });
    const pile = page.locator("[data-floating-actions]");
    if (way.floating) await pile.hover();
    const scope = way.floating ? pile : page.locator("main");
    await record(page);
    await scope.getByRole("button", { name: way.button }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(pile).toHaveCSS("opacity", "0");
    await page.waitForTimeout(500);
    await dialog.getByRole("button", { name: /^Fermer/ }).first().click();
    await expect(dialog).toHaveCount(0);
    expect(await recorded(page)).toHaveLength(1);
    await expect(pile).toHaveCSS("opacity", "1");
  });
}
