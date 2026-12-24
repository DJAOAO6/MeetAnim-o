import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";
import { loginAsSecretary } from "./helpers/secretary-login";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);
const PRACTITIONER = "praticien-test@pf-osteo-animale.fr";

/**
 * Affichage de l'agenda (intervalle, densité, heures, week-end) : appliqué
 * aussitôt, enregistré pour le compte sur demande, jamais pour un autre.
 */
async function resetPreferences() {
  await sql`DELETE FROM "AgendaPreferences" WHERE "userId" IN (SELECT id FROM "User" WHERE email IN (${PRACTITIONER}, 'secretariat-test@pf-osteo-animale.fr'))`;
}

test.describe.configure({ mode: "serial" });
test.beforeAll(resetPreferences);
test.afterAll(resetPreferences);

test("les réglages s'appliquent aussitôt et ne s'enregistrent que sur demande", async ({ page }) => {
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  const dayHeaders = page.getByRole("region", { name: "Planning de la semaine" }).getByTestId("agenda-day-heading");
  await expect(dayHeaders).toHaveCount(7);

  await page.getByRole("button", { name: "Affichage" }).click();
  await page.getByRole("tab", { name: "Grille" }).click();
  await expect(page.getByRole("button", { name: "30 min" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "1 h 30" }), "plus de cases de 1 h 30").toHaveCount(0);
  // Une séparation par intervalle : 13 h affichées, donc 13 demi-heures par jour (retour de Loïc, 2026-12-24).
  const lines = page.getByTestId("agenda-slot-line");
  await expect(lines).toHaveCount(7 * 13);
  await page.getByRole("button", { name: "15 min" }).click();
  await expect(lines).toHaveCount(7 * 39);
  // Un intervalle à soi ; hors bornes, la grille ne bouge pas.
  await page.getByLabel("Autre durée").fill("20");
  await expect(lines).toHaveCount(7 * 26);
  await page.getByLabel("Autre durée").fill("7");
  await expect(page.getByLabel("Autre durée")).toHaveAttribute("aria-invalid", "true");
  await expect(lines).toHaveCount(7 * 26);
  await page.getByRole("button", { name: "1 h", exact: true }).click();
  await expect(lines).toHaveCount(0);
  await page.getByRole("tab", { name: "Afficher" }).click();
  await page.getByRole("switch", { name: "Afficher le dimanche" }).click();
  await expect(dayHeaders, "dimanche masqué aussitôt").toHaveCount(6);
  // Cases d'une heure : 13 cases de 56 px entre 08:00 et 21:00.
  await expect.poll(async () => (await page.getByTestId("agenda-time-column").boundingBox())!.height).toBe(13 * 96);

  // Pas encore enregistré.
  const [before] = await sql`SELECT count(*)::int AS n FROM "AgendaPreferences" p JOIN "User" u ON u.id = p."userId" WHERE u.email = ${PRACTITIONER}`;
  expect(before.n).toBe(0);

  await page.getByRole("button", { name: "Définir comme affichage par défaut" }).click();
  await expect(page.getByText("Affichage enregistré")).toBeVisible();
  const [saved] = await sql`SELECT p."slotMinutes", p."showSunday" FROM "AgendaPreferences" p JOIN "User" u ON u.id = p."userId" WHERE u.email = ${PRACTITIONER}`;
  expect([saved.slotMinutes, saved.showSunday]).toEqual([60, false]);

  // Retrouvé à la prochaine ouverture.
  await page.reload({ waitUntil: "networkidle" });
  await expect(dayHeaders).toHaveCount(6);
});

test("l'affichage enregistré par un compte ne touche pas celui d'un autre", async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const page = await context.newPage();
    await loginAsSecretary(page);
    await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    await expect(page.getByRole("region", { name: "Planning de la semaine" }).getByTestId("agenda-day-heading"), "7 jours : l'affichage par défaut").toHaveCount(7);
    await page.getByRole("button", { name: "Affichage" }).click();
    await page.getByRole("tab", { name: "Grille" }).click();
    await expect(page.getByRole("button", { name: "30 min" })).toHaveAttribute("aria-pressed", "true");
  } finally {
    await context.close();
  }
});

test("9 h – 21 h, c'est 9 h – 21 h : ce qui en sort est signalé, et s'ouvre d'un clic", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Affichage" }).click();
  await page.getByLabel("Début des horaires visibles").selectOption("9");
  await page.keyboard.press("Escape");

  const labels = page.getByTestId("agenda-time-column").locator("span:not([data-testid])");
  await expect(labels.first()).toHaveText("09:00");
  await expect(labels.last()).toHaveText("21:00");

  // Aucune carte ne dépasse de la grille.
  const column = (await page.getByTestId("agenda-time-column").boundingBox())!;
  for (const box of await page.getByTestId("agenda-event").evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom })))) {
    expect(box.top).toBeGreaterThanOrEqual(column.y - 1);
    expect(box.bottom).toBeLessThanOrEqual(column.y + column.height + 1);
  }
  // Pas d'ascenseur vertical dans la grille.
  expect(await page.getByTestId("agenda-grid-scroller").evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);

  const markers = page.getByTestId("agenda-outside-range");
  if (await markers.count()) {
    await expect(markers.first()).toHaveAccessibleName(/rendez-vous (avant|après) \d{2}:00/);
    await markers.first().click();
    await expect(page.getByRole("dialog").first()).toBeVisible();
  }
});

test("la couleur d'un lieu s'applique aussitôt, partout, et reste propre au compte", async ({ page, browser }) => {
  const placeColor = (target: typeof page, key: string) => target.locator("[data-dashboard-theme]").evaluate((el, name) => getComputedStyle(el).getPropertyValue(`--place-${name}`).trim(), key);
  await resetPreferences();
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  const original = await placeColor(page, "home");
  await page.getByRole("button", { name: "Affichage" }).click();
  await page.getByRole("tab", { name: "Couleurs" }).click();
  const home = page.getByRole("group", { name: "Couleur : À domicile" });
  await expect(home.getByRole("button", { name: "Bleu canard" }), "la couleur d'origine est cochée").toHaveAttribute("aria-pressed", "true");
  await home.getByRole("button", { name: "Rose" }).click();
  await page.getByLabel("Autre couleur : En secteur").fill("#123456");
  await expect.poll(() => placeColor(page, "home")).toBe("#c2557f");

  const stored = async () => (await sql`SELECT p."cabinetColor", p."homeColor", p."sectorColor", p."slotMinutes" FROM "AgendaPreferences" p JOIN "User" u ON u.id = p."userId" WHERE u.email = ${PRACTITIONER}`)[0];
  await expect.poll(stored).toEqual({ cabinetColor: null, homeColor: "#c2557f", sectorColor: "#123456", slotMinutes: 30 });

  // Une autre page, après un chargement complet : les mêmes couleurs.
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  expect(await placeColor(page, "home")).toBe("#c2557f");
  expect(await placeColor(page, "sector")).toBe("#123456");

  // Un autre compte garde les siennes.
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const other = await context.newPage();
    await loginAsSecretary(other);
    await other.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    expect(await placeColor(other, "home")).toBe(original);
  } finally {
    await context.close();
  }

  // Retour à l'origine.
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Affichage" }).click();
  await page.getByRole("tab", { name: "Couleurs" }).click();
  await page.getByRole("button", { name: "Rétablir les couleurs d’origine" }).click();
  await expect.poll(stored).toMatchObject({ homeColor: null, sectorColor: null });
  expect(await placeColor(page, "home")).toBe(original);
});

test("« Voir plus » : une couleur par prestation, sur ses rendez-vous, propre au compte", async ({ page, browser }) => {
  await resetPreferences();
  const id = "e2e-couleur-prestation";
  const [service] = await sql`SELECT id, name FROM "Service" WHERE active AND "organizationId" = 'org-1002-pattes' ORDER BY "createdAt", id LIMIT 1`;
  const [day] = await sql`SELECT to_char((now() AT TIME ZONE 'Europe/Paris')::date + 40, 'YYYY-MM-DD') AS d`;
  await sql`DELETE FROM "Appointment" WHERE id = ${id}`;
  await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "serviceName", mode, location, price, status, notes, "updatedAt")
    VALUES (${id}, ${`${day.d}T00:00:00.000Z`}, '10:00', 60, 'Coline Couleur', 'Arcenciel', ${service.name}, 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now())`;
  const url = `/dashboard/agenda?date=${day.d}`;
  const background = (target: typeof page) => target.locator("[data-testid='agenda-event'][aria-label*='Arcenciel']").evaluate((card) => getComputedStyle(card).backgroundColor);
  try {
    await page.goto(url, { waitUntil: "networkidle" });
    const before = await background(page);
    await page.getByRole("button", { name: "Affichage" }).click();
    await page.getByRole("tab", { name: "Couleurs" }).click();
    const row = page.getByRole("button", { name: new RegExp(`^${service.name}`) });
    await expect(row, "rien n'est montré d'office").toHaveCount(0);
    await page.getByRole("button", { name: "Voir plus : couleurs par prestation" }).click();
    await row.click();
    await page.getByRole("group", { name: `Couleur : ${service.name}` }).getByRole("button", { name: "Vert", exact: true }).click();
    await expect.poll(() => background(page)).not.toBe(before);
    const stored = async () => (await sql`SELECT p."serviceColors" AS c FROM "AgendaPreferences" p JOIN "User" u ON u.id = p."userId" WHERE u.email = ${PRACTITIONER}`)[0]?.c;
    await expect.poll(stored).toEqual({ [service.id as string]: "#5d8a3a" });
    const green = await background(page);
    await page.reload({ waitUntil: "networkidle" });
    expect(await background(page), "retrouvée au chargement").toBe(green);

    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      const other = await context.newPage();
      await loginAsSecretary(other);
      await other.goto(url, { waitUntil: "networkidle" });
      expect(await background(other), "un autre compte garde les siennes").toBe(before);
    } finally {
      await context.close();
    }

    await page.getByRole("button", { name: "Affichage" }).click();
    await page.getByRole("tab", { name: "Couleurs" }).click();
    await page.getByRole("button", { name: "Rétablir les couleurs d’origine" }).click();
    await expect.poll(stored).toEqual({});
    expect(await background(page)).toBe(before);
  } finally {
    await sql`DELETE FROM "Appointment" WHERE id = ${id}`;
  }
});
