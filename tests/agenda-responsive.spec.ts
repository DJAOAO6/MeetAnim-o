import { config } from "dotenv";
import { expect, test, type Page } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * Agenda sur tablette et téléphone (façon Google Agenda, 2026-12-21) : les
 * sept jours tiennent à l'écran sans défilement latéral, le « + » flottant
 * porte les actions, navigation jour par jour à portée de pouce, 44 px.
 */
async function pageOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

/** Les vues : dans la feuille « Vues et affichage » sous 768 px, dans la barre au-delà. */
async function chooseView(page: Page, name: string) {
  if (page.viewportSize()!.width >= 768) { await page.getByRole("button", { name, exact: true }).click(); return; }
  await page.getByRole("button", { name: "Vues et affichage de l’agenda" }).click();
  await page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

for (const width of [390, 768, 1024]) {
  test(`${width} px : les sept jours de la semaine tiennent sans défilement latéral`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    await chooseView(page, "Semaine");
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
    const trigger = page.getByRole("button", { name: /^Actions rapides/ });
    const menu = page.getByRole("menu", { name: "Actions rapides" });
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
    await expect(page.getByRole("button", { name: "Fermer les actions rapides" })).toBeVisible();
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
    await chooseView(page, "Mois");
    const day = page.getByRole("button", { name: /^Ouvrir la journée du .* 15 / });
    const label = (await day.getAttribute("aria-label"))!.replace("Ouvrir la journée du ", "");
    await day.click();
    await expect(page.getByRole("region", { name: "Planning du jour" })).toBeVisible();
    const strip = page.getByTestId("agenda-day-strip");
    await expect(strip).toBeInViewport();
    await expect(strip.getByRole("button", { pressed: true })).toHaveAccessibleName(new RegExp(label, "i"));
  });
}

test("ordinateur : un clic sur un jour du mois ouvre cette journée", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Mois", exact: true }).click();
  const day = page.getByRole("button", { name: /^Ouvrir la journée du .* 15 / });
  const label = (await day.getAttribute("aria-label"))!.replace("Ouvrir la journée du ", "");
  // En haut de la case : une étiquette de rendez-vous peut en couvrir le milieu.
  await day.click({ position: { x: 12, y: 12 } });
  await expect(page.getByRole("region", { name: "Planning du jour" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Jour", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("agenda-toolbar").getByRole("heading", { level: 2 })).toContainText(new RegExp(label, "i"));
  // Revenir au mois se fait en un clic.
  await page.getByRole("button", { name: "Mois", exact: true }).click();
  await expect(day).toBeVisible();
});

test("ordinateur : un clic sur un rendez-vous du mois ouvre ce rendez-vous, pas la journée", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Mois", exact: true }).click();
  const label = page.getByRole("button", { name: /^Ouvrir le rendez-vous de / }).first();
  const animal = (await label.getAttribute("aria-label"))!.replace(/^Ouvrir le rendez-vous de (.*), \d{2}:\d{2}$/, "$1");
  await label.click();
  await expect(page.getByRole("dialog").first()).toContainText(animal);
  await expect(page.getByRole("region", { name: "Planning du mois" })).toBeVisible();
});

test("ordinateur : « Affichage » s'ouvre dans les quatre vues", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  for (const view of ["Jour", "Semaine", "Mois", "Année"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    await page.getByRole("button", { name: "Affichage" }).click();
    const panel = page.getByRole("group", { name: "Affichage de l’agenda" });
    await expect(panel).toBeVisible();
    await panel.getByRole("tab", { name: "Grille" }).click();
    await expect(panel.getByText("Ces réglages s’appliquent aux vues Jour et Semaine.")).toHaveCount(view === "Mois" || view === "Année" ? 1 : 0);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
  }
});

test("ordinateur : le même « + » qu’au doigt, et le bouton double reste", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Autres actions d’ajout" })).toBeVisible();
  await page.getByRole("button", { name: /^Actions rapides/ }).click();
  await expect(page.getByRole("menu", { name: "Actions rapides" }).getByRole("menuitem")).toHaveCount(3);
});

test("bureau : la semaine tient sans défilement latéral", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  const scroller = page.getByTestId("agenda-grid-scroller");
  expect(await scroller.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test("téléphone : vue Jour, on passe d'un jour à l'autre depuis la bande", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  const strip = page.getByTestId("agenda-day-strip");
  await expect(strip).toBeVisible();
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

  // La semaine en sept cases ; les flèches ont laissé la place au glissement
  // (chantier téléphone, lot 2), testé au doigt dans agenda-gestes.
  const current = strip.locator("button[aria-current='date']");
  const before = (await current.getAttribute("aria-label"))!;
  await strip.locator("button[aria-pressed='false']").first().click();
  await expect(current).not.toHaveAttribute("aria-label", before);
  await strip.getByRole("button", { name: before, exact: true }).click();
  await expect(current).toHaveAttribute("aria-label", before);

  // Cibles tactiles : 44 px au moins.
  for (const target of [current, page.getByRole("button", { name: "Aujourd’hui" }), page.getByRole("button", { name: "Vues et affichage de l’agenda" }), page.getByRole("button", { name: /, choisir une date$/ })]) {
    const box = (await target.boundingBox())!;
    expect(box.height, "cible de 44 px").toBeGreaterThanOrEqual(44);
  }
});

test("390 px : trois rendez-vous qui se chevauchent le dimanche restent dans leur journée", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  const sunday = new Date();
  sunday.setDate(sunday.getDate() + ((7 - sunday.getDay()) % 7));
  const day = `${sunday.getFullYear()}-${String(sunday.getMonth() + 1).padStart(2, "0")}-${String(sunday.getDate()).padStart(2, "0")}`;
  const [client] = await sql`SELECT a.id AS animal, a."clientId" AS client FROM "Animal" a LIMIT 1`;
  const clear = () => sql`DELETE FROM "Appointment" WHERE id LIKE 'e2e-dimanche-%'`;
  await clear();
  try {
    for (const index of [1, 2, 3]) {
      await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientId", "animalId", "clientName", "animalName", "serviceName", mode, location, price, status, notes, "createdAt", "updatedAt")
        VALUES (${`e2e-dimanche-${index}`}, ${`${day}T00:00:00.000Z`}, ${`10:${index}7`}, 60, ${client.client}, ${client.animal}, 'Essai Dimanche', ${`Dimanche ${index}`}, 'Ostéopathie', 'CABINET', 'Cabinet', 55, 'CONFIRMED', '', now(), now())`;
    }
    await page.setViewportSize({ width: 390, height: 1000 });
    await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    await chooseView(page, "Semaine");
    const events = page.getByTestId("agenda-event").filter({ hasText: "Dimanche" });
    await expect(events).toHaveCount(3);
    const limit = await page.getByTestId("agenda-slot-layer").last().evaluate((cell) => cell.getBoundingClientRect().right);
    for (const event of await events.all()) {
      const box = (await event.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(limit);
      expect(box.width, "toujours assez large pour le doigt").toBeGreaterThanOrEqual(24);
    }
    expect(await page.getByTestId("agenda-grid-scroller").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  } finally {
    await clear();
  }
});
