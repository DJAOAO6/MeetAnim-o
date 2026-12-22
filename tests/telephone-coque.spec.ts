import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { withSectorRight, withoutSectorRight } from "./helpers/sector-right";

/**
 * Coque du téléphone et de la tablette (chantier téléphone et tablette, lot 1,
 * maquettes validées par Loïc le 2026-12-22 ; DESIGN.md §7) : barre du bas en
 * pilule, « + » unique, feuille « Plus », retour du téléphone. Au doigt.
 */
const bar = (page: Page) => page.getByRole("navigation", { name: "Navigation principale (mobile)" });
const plus = (page: Page) => page.getByRole("button", { name: /^Actions rapides/ });
const menu = (page: Page) => page.getByRole("menu", { name: "Actions rapides" });

/** Un doigt qui glisse, par le protocole du navigateur : de vrais événements tactiles. */
async function swipe(page: Page, from: { x: number; y: number }, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (let step = 1; step <= 8; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x, y: from.y + (dy * step) / 8 }] });
    await page.waitForTimeout(30);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

for (const [width, height] of [[390, 844], [320, 640]] as const) {
  test(`${width} px : barre à cinq entrées, « + » posé au-dessus, rien ne déborde`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
    const barBox = (await bar(page).boundingBox())!;
    expect([barBox.x, barBox.width, barBox.height, height - barBox.y - barBox.height]).toEqual([12, width - 24, 70, 16]);
    const entries = bar(page).locator("a, button");
    await expect(entries).toHaveCount(5);
    for (const entry of await entries.all()) {
      const box = (await entry.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await expect(bar(page).getByRole("link", { name: "Clients" })).toHaveAttribute("aria-current", "page");

    const plusBox = (await plus(page).boundingBox())!;
    expect([plusBox.width, plusBox.height, width - plusBox.x - plusBox.width, height - plusBox.y - plusBox.height]).toEqual([60, 60, 16, 102]);

    // Les actions tiennent à l'écran, entières, à 56 px de haut.
    await plus(page).tap();
    for (const item of await menu(page).getByRole("menuitem").all()) {
      const box = (await item.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.height).toBe(56);
      expect(await item.locator("span").first().evaluate((label) => label.scrollWidth - label.clientWidth), "intitulé entier").toBeLessThanOrEqual(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("le « + » porte les actions de la page, le rendez-vous toujours sous le pouce", async ({ page }) => {
  const expected: [string, string[]][] = [
    ["/dashboard", ["Gestion", "Nouveau rendez-vous"]],
    ["/dashboard/agenda", ["Gestion", "Bloquer un créneau", "Nouveau rendez-vous"]],
    ["/dashboard/clients", ["Gestion", "Nouveau client", "Nouveau rendez-vous"]],
    ["/dashboard/rappels", ["Gestion", "Programmer une relance", "Nouveau rendez-vous"]],
  ];
  for (const [path, labels] of expected) {
    await page.goto(path, { waitUntil: "networkidle" });
    await plus(page).tap();
    const items = menu(page).getByRole("menuitem");
    await expect(items).toHaveCount(labels.length);
    for (const [index, label] of labels.entries()) await expect(items.nth(index)).toHaveAccessibleName(new RegExp(`^${label}`));
  }
  // Fiche d'un client : tout y est rapporté à ce client.
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  await page.locator('main a[href^="/dashboard/clients/"]').filter({ visible: true }).first().tap();
  await expect(page).toHaveURL(/\/dashboard\/clients\/[^/]+$/);
  await plus(page).tap();
  await expect(menu(page).getByRole("menuitem")).toHaveCount(4);
  await expect(menu(page).getByRole("menuitem").last()).toHaveAccessibleName(/^Rendez-vous pour /);
  await menu(page).getByRole("menuitem", { name: "Ajouter un document" }).tap();
  await expect(page.getByRole("dialog", { name: "Ajouter un document" })).toBeVisible();

  await page.goto("/dashboard/parametres", { waitUntil: "networkidle" });
  await expect(plus(page), "la barre d'enregistrement occupe le bas de page").toHaveCount(0);
});

test("sans le droit de gérer les Secteurs, Relances prend leur place dans la barre et quitte « Plus »", async ({ page }) => {
  const relances = async () => {
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const inBar = await bar(page).getByRole("link", { name: "Relances" }).count();
    await expect(bar(page).locator("a, button")).toHaveCount(5);
    await bar(page).getByRole("button", { name: "Plus" }).tap();
    const sheet = page.getByRole("dialog", { name: "Plus" });
    await expect(sheet).toBeVisible();
    return { inBar, inSheet: await sheet.getByRole("link", { name: "Relances" }).count() };
  };
  await withoutSectorRight(async () => { expect(await relances()).toEqual({ inBar: 1, inSheet: 0 }); });
  await withSectorRight(async () => { expect(await relances()).toEqual({ inBar: 0, inSheet: 1 }); });
});

test("le retour du téléphone ferme ce qui est ouvert, puis seulement change de page", async ({ page }) => {
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await bar(page).getByRole("link", { name: "Agenda" }).tap();
  await expect(page).toHaveURL(/\/dashboard\/agenda/);
  await expect(plus(page)).toBeVisible();

  await plus(page).tap();
  await expect(menu(page)).not.toHaveAttribute("inert", "");
  await page.goBack();
  await expect(menu(page)).toHaveAttribute("inert", "");
  await expect(page).toHaveURL(/\/dashboard\/agenda/);

  // Une fenêtre ouverte depuis le « + ».
  await plus(page).tap();
  await menu(page).getByRole("menuitem", { name: "Bloquer un créneau" }).tap();
  const dialog = page.getByRole("dialog", { name: /Bloquer/ });
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/dashboard\/agenda/);

  // Fermée par sa croix : le retour suivant quitte la page, sans appui perdu.
  await bar(page).getByRole("button", { name: "Plus" }).tap();
  await page.getByRole("dialog", { name: "Plus" }).getByRole("button", { name: /Fermer/ }).tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("une saisie commencée n'est pas perdue par un retour", async ({ page }) => {
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  await plus(page).tap();
  await menu(page).getByRole("menuitem", { name: "Nouveau client" }).tap();
  const dialog = page.getByRole("dialog", { name: "Nouveau client" });
  await dialog.getByLabel(/^Prénom/).first().fill("Capucine");
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Quitter sans enregistrer ?" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Quitter sans enregistrer ?" })).toHaveCount(0);
  await expect(dialog.getByLabel(/^Prénom/).first()).toHaveValue("Capucine");
  await expect(page).toHaveURL(/\/dashboard\/clients$/);
});

test("une page ouverte depuis « Plus » s'affiche, et le retour ramène d'où l'on vient", async ({ page }) => {
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  await bar(page).getByRole("button", { name: "Plus" }).tap();
  await page.getByRole("dialog", { name: "Plus" }).getByRole("link", { name: "Carte" }).tap();
  await expect(page).toHaveURL(/\/dashboard\/carte/);
  await expect(page.getByRole("heading", { name: "Carte des clients", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard\/clients$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("la poignée d'une feuille : tirée elle ferme, à peine bougée elle remonte, touchée elle ferme", async ({ page }) => {
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  const sheet = page.getByRole("dialog", { name: "Plus" });
  const open = async () => {
    await bar(page).getByRole("button", { name: "Plus" }).tap();
    await expect(sheet).toBeVisible();
    // Posée : le bas de la feuille touche le bas de l'écran.
    await expect.poll(async () => { const box = await sheet.boundingBox(); return box && Math.round(box.y + box.height); }).toBe(page.viewportSize()!.height);
    const box = (await sheet.locator("[data-sheet-handle]").boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + 14 };
  };
  let handle = await open();
  await swipe(page, handle, 30);
  await page.waitForTimeout(400);
  await expect(sheet, "tirée de 30 px : elle reste").toBeVisible();
  await expect.poll(async () => { const box = (await sheet.boundingBox())!; return Math.round(box.y + box.height); }).toBe(page.viewportSize()!.height);
  await swipe(page, handle, 180);
  await expect(sheet, "tirée de 180 px : elle ferme").toHaveCount(0);
  handle = await open();
  await page.touchscreen.tap(handle.x, handle.y);
  await expect(sheet, "touchée : elle ferme").toHaveCount(0);
});

test("clavier à l'écran : ni barre du bas ni « + » sur la saisie", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  await page.getByRole("searchbox", { name: "Rechercher un client" }).or(page.getByLabel("Rechercher un client", { exact: true })).first().tap();
  await expect(bar(page)).toBeVisible();
  // Android rétrécit la page de la hauteur du clavier.
  await page.setViewportSize({ width: 390, height: 520 });
  await expect(bar(page)).toBeHidden();
  await expect(page.locator("[data-floating-mobile]")).toBeHidden();
  // Clavier replié, champ encore choisi : la barre revient.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(bar(page)).toBeVisible();
  await expect(plus(page)).toBeVisible();
});

test("en bas de page, ni la barre ni le « + » ne cachent la dernière ligne", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/dashboard", "/dashboard/agenda", "/dashboard/clients", "/dashboard/rappels"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    const { last, limit } = await page.evaluate(() => {
      const visible = (element: Element) => { const box = element.getBoundingClientRect(); return box.width > 0 && box.height > 0; };
      const bottoms = Array.from(document.querySelectorAll("main a, main button, main p, main li, main td")).filter((element) => visible(element) && !element.closest(".fixed, .sticky, [inert]")).map((element) => element.getBoundingClientRect().bottom);
      return { last: Math.max(...bottoms), limit: document.querySelector("[data-floating-mobile] > button")!.getBoundingClientRect().top };
    });
    expect(last, path).toBeLessThanOrEqual(limit);
  }
});

test("grand écran tactile : version tablette, menu étroit et « + » unique", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1024 });
  for (const path of ["/dashboard", "/dashboard/agenda", "/dashboard/clients"]) {
    await page.goto(path, { waitUntil: "networkidle" });
    await expect.poll(async () => (await page.locator("aside.dashboard-sidebar").boundingBox())?.width, path).toBe(88);
    await expect(page.locator("[data-floating-actions]")).toBeHidden();
    await expect(bar(page)).toBeHidden();
    const box = (await plus(page).boundingBox())!;
    expect([1366 - box.x - box.width, 1024 - box.y - box.height], path).toEqual([24, 24]);
  }
});

test.describe("à la souris", () => {
  test.use({ hasTouch: false, isMobile: false });

  test("le même écran garde la version ordinateur", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 1024 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await expect.poll(async () => (await page.locator("aside.dashboard-sidebar").boundingBox())?.width).toBe(260);
    await expect(page.locator("[data-floating-actions]")).toBeVisible();
    await expect(page.locator("[data-floating-mobile]")).toBeHidden();
    // « Précédent » garde son sens : aucune étape ajoutée par une fenêtre.
    const before = await page.evaluate(() => window.history.length);
    await page.locator("[data-floating-actions]").getByRole("button", { name: "Nouveau rendez-vous" }).click();
    await expect(page.getByRole("dialog", { name: /Nouveau rendez-vous/ })).toBeVisible();
    expect(await page.evaluate(() => window.history.length)).toBe(before);
  });
});

test("application : le manifeste est sur l’espace professionnel, jamais sur la page de réservation", async ({ page, request }) => {
  const manifest = page.locator('link[rel="manifest"]');
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await expect(manifest).toHaveAttribute("href", "/application.webmanifest");
  const content = await (await request.get("/application.webmanifest")).json() as { start_url: string; display: string; icons: { src: string; sizes: string }[] };
  expect([content.start_url, content.display]).toEqual(["/dashboard", "standalone"]);
  for (const icon of content.icons) {
    const size = await page.evaluate(async (src) => { const image = new Image(); image.src = src; await image.decode(); return `${image.naturalWidth}x${image.naturalHeight}`; }, icon.src);
    expect(size, icon.src).toBe(icon.sizes);
  }
  // La barre du téléphone a la couleur de la page.
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", /^#[0-9a-f]{6}$/i);

  // Une vraie page de réservation, avec son nom : une page introuvable ne prouverait rien.
  await page.goto("/reserver/pauline-faucillon", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(manifest).toHaveCount(0);
});

test("« Installer l’application » : la marche à suivre, l’installation du navigateur, puis plus rien une fois installée", async ({ page }) => {
  const row = page.getByRole("dialog", { name: "Plus" }).getByRole("button", { name: /Installer l’application/ });
  const openMore = async () => {
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await bar(page).getByRole("button", { name: "Plus" }).tap();
    await expect(page.getByRole("dialog", { name: "Plus" })).toBeVisible();
  };
  await openMore();
  await row.tap();
  const guide = page.getByRole("dialog", { name: "Installer l’application" });
  await expect(guide.getByRole("listitem")).toHaveCount(3);

  // Android : le navigateur propose, notre bouton déclenche.
  await openMore();
  await page.evaluate(() => {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: async () => { document.documentElement.dataset.prompted = "oui"; } });
    window.dispatchEvent(event);
  });
  await row.tap();
  await expect(page.locator("html")).toHaveAttribute("data-prompted", "oui");
  await expect(guide).toHaveCount(0);

  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await openMore();
  await expect(row).toHaveCount(0);
});
