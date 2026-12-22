import { config } from "dotenv";
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

/**
 * L'agenda et l'accueil au doigt (chantier téléphone et tablette, lot 2,
 * maquettes validées par Loïc le 2026-12-22 ; DESIGN.md §7 ter) : une seule
 * barre, tourner la page, tenir un rendez-vous, tirer sa fiche. Chaque geste
 * est rejoué par de vrais événements tactiles, et son bouton vérifié.
 */
type Point = { x: number; y: number };

/** Doigt posé, gardé `holdMs`, promené d'un point à l'autre, puis relevé (sauf `keep`). */
async function finger(page: Page, from: Point, stops: Array<Point & { wait?: number }>, { holdMs = 0, keep = false } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  if (holdMs) await page.waitForTimeout(holdMs);
  let last = from;
  for (const stop of stops) {
    for (let step = 1; step <= 6; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: last.x + ((stop.x - last.x) * step) / 6, y: last.y + ((stop.y - last.y) * step) / 6 }] });
      await page.waitForTimeout(20);
    }
    last = stop;
    if (stop.wait) await page.waitForTimeout(stop.wait);
  }
  // Le doigt s'arrête avant de se lever : sinon Chromium simule un élan sans
  // fin et avale l'appui suivant, même sur une page vide.
  const lift = async () => {
    if (stops.length) await page.waitForTimeout(150);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  if (!keep) await lift();
  return lift;
}

const CLIENT = "E2E Gestes";
const pad = (value: number) => String(value).padStart(2, "0");
const idOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** Un mercredi ouvert, dans trois semaines environ : ni aujourd'hui, ni un week-end. */
const wednesday = new Date(Date.now() + 21 * 24 * 3600_000);
wednesday.setDate(wednesday.getDate() + ((3 - wednesday.getDay() + 7) % 7));
const dayId = idOf(wednesday);
const shifted = (days: number) => { const date = new Date(wednesday); date.setDate(date.getDate() + days); return date; };
const longDay = (date: Date) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(date);

const strip = (page: Page) => page.getByTestId("agenda-day-strip");
const currentDay = (page: Page) => strip(page).locator("button[aria-current='date']");
const card = (page: Page) => page.getByTestId("agenda-event").filter({ hasText: "Glissou" });

/** Deux heures libres ce jour-là et le lendemain : le geste ne doit pas être refusé pour une autre raison. */
async function insertAppointment(): Promise<string> {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "Appointment" WHERE "clientName" = ${CLIENT}`;
  const rows = await sql`SELECT start, duration FROM "Appointment" WHERE date::date IN (${dayId}::date, ${idOf(shifted(1))}::date) AND status <> 'CANCELLED'`;
  const tours = await sql`SELECT "startTime" FROM "Tour" WHERE status = 'ACTIVE'`;
  const taken = (hour: number) => rows.some((row) => {
    const start = Number(String(row.start).slice(0, 2)) + Number(String(row.start).slice(3, 5)) / 60;
    return start < hour + 2 && start + Number(row.duration) / 60 > hour - 1;
  }) || tours.some((row) => Number(String(row.startTime).slice(0, 2)) === hour);
  const hour = [9, 10, 14, 15, 16].find((candidate) => !taken(candidate));
  if (!hour) throw new Error("Aucun créneau libre pour l’essai");
  await sql`INSERT INTO "Appointment" ("id", "date", "start", "duration", "clientName", "animalName", "serviceName", "mode", "location", "price", "status", "notes", "createdAt", "updatedAt")
    VALUES (${`e2e-gestes-${Date.now()}`}, ${`${dayId}T00:00:00.000Z`}, ${`${pad(hour)}:00`}, 60, ${CLIENT}, 'Glissou', 'Séance test', 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now())`;
  return `${pad(hour)}:00`;
}
test.afterAll(async () => { await neon(process.env.DATABASE_URL!)`DELETE FROM "Appointment" WHERE "clientName" = ${CLIENT}`; });

async function openDay(page: Page, id = dayId) {
  await page.goto(`/dashboard/agenda?date=${id}`, { waitUntil: "networkidle" });
  await expect(strip(page)).toBeVisible();
}
async function chooseView(page: Page, name: string) {
  await page.getByRole("button", { name: "Vues et affichage de l’agenda" }).tap();
  await page.getByRole("dialog").getByRole("button", { name, exact: true }).tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function centerOf(page: Page) {
  await card(page).evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(200);
  const box = (await card(page).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("tourner la page : le jour, la semaine et le mois suivent le doigt", async ({ page }) => {
  await openDay(page);
  await expect(currentDay(page)).toHaveAttribute("aria-label", new RegExp(longDay(wednesday)));

  // Vers la gauche : le lendemain. Vers la droite : la veille.
  await finger(page, { x: 300, y: 420 }, [{ x: 120, y: 428 }]);
  await expect(currentDay(page)).toHaveAttribute("aria-label", new RegExp(longDay(shifted(1))));
  await page.waitForTimeout(400);
  await finger(page, { x: 100, y: 420 }, [{ x: 290, y: 415 }]);
  await expect(currentDay(page)).toHaveAttribute("aria-label", new RegExp(longDay(wednesday)));
  await page.waitForTimeout(400);

  // Du bord (le retour du téléphone), en biais, ou trop court : rien ne tourne.
  await finger(page, { x: 8, y: 420 }, [{ x: 200, y: 420 }]);
  await finger(page, { x: 300, y: 520 }, [{ x: 200, y: 400 }]);
  await finger(page, { x: 300, y: 420 }, [{ x: 270, y: 420, wait: 300 }]);
  await page.waitForTimeout(400);
  await expect(currentDay(page)).toHaveAttribute("aria-label", new RegExp(longDay(wednesday)));
  // Rien ne reste décalé après coup.
  expect(await page.getByRole("region", { name: "Planning du jour" }).evaluate((element) => element.style.getPropertyValue("--swipe-x"))).toBe("");

  // La bande des jours avance d'une semaine, le jour de la semaine reste.
  const stripBox = (await strip(page).boundingBox())!;
  await finger(page, { x: 300, y: stripBox.y + 40 }, [{ x: 90, y: stripBox.y + 42 }]);
  await expect(currentDay(page)).toHaveAttribute("aria-label", new RegExp(longDay(shifted(7))));
  // Même chose au bouton.
  await strip(page).getByRole("button", { name: new RegExp(longDay(shifted(8))) }).tap();
  await expect(currentDay(page)).toHaveAttribute("aria-label", new RegExp(longDay(shifted(8))));

  await openDay(page);
  await chooseView(page, "Semaine");
  const firstDay = page.getByTestId("agenda-day-heading").first();
  const before = await firstDay.innerText();
  await finger(page, { x: 320, y: 420 }, [{ x: 120, y: 424 }]);
  await expect(firstDay).not.toHaveText(before);

  await chooseView(page, "Mois");
  const month = page.getByRole("button", { name: /, choisir une date$/ });
  const monthBefore = (await month.textContent())!;
  await page.waitForTimeout(200);
  await finger(page, { x: 320, y: 420 }, [{ x: 120, y: 424 }]);
  await expect(month).not.toHaveText(monthBefore);
  await page.waitForTimeout(400);
  await finger(page, { x: 100, y: 420 }, [{ x: 300, y: 424 }]);
  await expect(month).toHaveText(monthBefore);
});

test("une seule barre : vues, calendrier du mois, aujourd’hui ; le retour referme", async ({ page }) => {
  await openDay(page);
  await expect(page.locator(".dashboard-mobile-header")).toBeHidden();
  await expect(page.getByTestId("agenda-toolbar")).toBeHidden();
  // Les demandes ne s'annoncent que sur le « + ».
  await expect(page.getByRole("button", { name: /demandes? à traiter/ })).toHaveCount(0);
  for (const button of await page.locator("[data-page-bar] button").all()) {
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  // La grille commence dans le premier quart de l'écran.
  expect((await page.getByTestId("agenda-grid-scroller").boundingBox())!.y).toBeLessThan(844 / 4 + 40);

  const title = page.getByRole("button", { name: /, choisir une date$/ });
  await title.tap();
  const panel = page.getByTestId("agenda-calendar-panel");
  await expect(panel).toBeVisible();
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/\/dashboard\/agenda/);

  await title.tap();
  await panel.getByRole("button", { name: "Mois suivant" }).tap();
  const inNextMonth = new Date(wednesday.getFullYear(), wednesday.getMonth() + 1, 15, 12);
  await panel.getByRole("button", { name: new RegExp(longDay(inNextMonth)) }).tap();
  await expect(panel).toHaveCount(0);
  await expect(currentDay(page)).toHaveAttribute("aria-label", new RegExp(longDay(inNextMonth)));

  await page.getByRole("button", { name: "Aujourd’hui", exact: true }).tap();
  await expect(currentDay(page)).toHaveAttribute("aria-label", new RegExp(longDay(new Date())));

  // Un filtre actif se voit, et s'enlève d'un appui.
  await page.getByRole("button", { name: "Vues et affichage de l’agenda" }).tap();
  await page.getByRole("button", { name: "Heures affichées et couleurs" }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Cabinet", exact: true }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Fermer" }).tap();
  const chip = page.getByRole("button", { name: /Retirer le filtre/ });
  await expect(chip).toContainText("Cabinet seulement");
  await chip.tap();
  await expect(chip).toHaveCount(0);
});

test("tenir un rendez-vous : poignée de durée, puis jour voisin au bord de l’écran", async ({ page }) => {
  await insertAppointment();
  const start = await (async () => { await openDay(page); return centerOf(page); })();

  // Appui long relâché sur place : la fiche ne s'ouvre pas, la poignée apparaît.
  await finger(page, start, [], { holdMs: 700 });
  const handle = page.getByTestId("agenda-resize-handle");
  await expect(handle).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const grip = (await handle.boundingBox())!;
  expect(Math.min(grip.width, grip.height)).toBeGreaterThanOrEqual(44);
  await finger(page, { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }, [{ x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 + 24 }]);
  const resize = page.getByRole("dialog", { name: "Changer la durée ?" });
  await expect(resize).toContainText("60 min → 75 min");
  await resize.getByRole("button", { name: "Annuler" }).tap();
  await expect(resize).toHaveCount(0);

  // Tenu sur le bord droit : le lendemain s'affiche, le rendez-vous toujours au doigt.
  const from = await centerOf(page);
  const lift = await finger(page, from, [{ x: 384, y: from.y, wait: 850 }, { x: 200, y: from.y }], { holdMs: 650, keep: true });
  await expect(currentDay(page)).toHaveAttribute("aria-label", new RegExp(longDay(shifted(1))));
  await lift();
  const move = page.getByRole("dialog", { name: "Déplacer ce rendez-vous ?" });
  await expect(move).toContainText(longDay(shifted(1)));
  await move.getByRole("button", { name: "Déplacer" }).tap();
  await expect.poll(async () => {
    const rows = await neon(process.env.DATABASE_URL!)`SELECT "date"::date::text AS day FROM "Appointment" WHERE "clientName" = ${CLIENT}`;
    return rows[0].day;
  }).toBe(idOf(shifted(1)));
});

test("tenir un rendez-vous en bas de l’écran fait défiler la journée", async ({ page }) => {
  await insertAppointment();
  await openDay(page);
  const from = await centerOf(page);
  const before = await page.evaluate(() => window.scrollY);
  const lift = await finger(page, from, [{ x: from.x, y: 730, wait: 500 }], { holdMs: 650, keep: true });
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 40);
  await lift();
});

test("la fiche : trois grands boutons, tirée pour fermer, le retour aussi", async ({ page }) => {
  await insertAppointment();
  await openDay(page);
  await centerOf(page);
  const sheet = page.getByRole("dialog", { name: /Rendez-vous de Glissou/ });
  const settled = async () => { await expect(sheet).toBeVisible(); await page.waitForTimeout(300); };

  await card(page).tap();
  await settled();
  // Au cabinet : la fiche client à la place de l'itinéraire (ici, sans client rattaché ni téléphone : modifier seul).
  await expect(sheet.getByRole("link", { name: "Itinéraire" })).toHaveCount(0);
  for (const name of ["Modifier", "Marquer comme terminé", "Déplacer", "Annuler le rendez-vous"]) {
    const box = (await sheet.getByRole("button", { name }).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  const top = (await sheet.boundingBox())!.y;
  // Un tiré court la laisse, un tiré franc la ferme.
  await finger(page, { x: 200, y: top + 60 }, [{ x: 200, y: top + 90, wait: 250 }]);
  await page.waitForTimeout(300);
  await expect(sheet).toBeVisible();
  await finger(page, { x: 200, y: top + 60 }, [{ x: 200, y: top + 260 }]);
  await expect(sheet).toHaveCount(0);

  await card(page).tap();
  await settled();
  await page.goBack();
  await expect(sheet).toHaveCount(0);

  // Petit écran : la fiche ne tient pas, on la tire vers le haut ou on touche la poignée.
  await page.setViewportSize({ width: 320, height: 568 });
  await centerOf(page);
  await card(page).tap();
  await settled();
  const compact = (await sheet.boundingBox())!;
  await finger(page, { x: 160, y: compact.y + 60 }, [{ x: 160, y: compact.y - 40 }]);
  await expect.poll(async () => (await sheet.boundingBox())!.height).toBeGreaterThan(compact.height + 40);
  await sheet.getByRole("button", { name: "Annuler le rendez-vous" }).scrollIntoViewIfNeeded();
  await expect(sheet.getByRole("button", { name: "Annuler le rendez-vous" })).toBeInViewport();
  await sheet.getByRole("button", { name: "Fermer la fiche" }).tap();
  await expect(sheet).toHaveCount(0);
});

test("l’accueil : demandes acceptées sur place, rien ne déborde", async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 844], [820, 1180]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const overview = page.getByTestId("dashboard-handheld");
    await expect(overview.getByRole("region", { name: "Prochain rendez-vous" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByTestId("dashboard-grid").getByRole("heading", { name: /Planning du jour|Demandes en attente|Relances à envoyer/ })).toHaveCount(0);
    const widest = await overview.locator("section").evaluateAll((sections) => Math.max(...sections.map((section) => section.getBoundingClientRect().right)));
    expect(widest).toBeLessThanOrEqual(width);
    const requests = overview.getByTestId("handheld-request").filter({ visible: true });
    expect(await requests.count()).toBeLessThanOrEqual(width < 768 ? 2 : 3);
    for (const control of await overview.locator("a, button").filter({ visible: true }).all()) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  }
  const accept = page.getByRole("button", { name: /^Accepter la demande/ }).filter({ visible: true }).first();
  if (await accept.count()) {
    await accept.tap();
    const confirm = page.getByRole("dialog", { name: "Accepter cette demande ?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Revenir" }).tap();
    await expect(confirm).toHaveCount(0);
  }
});
