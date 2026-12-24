import { expect, test, type Page } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Premiers retours de Pauline (2026-12-24) : rappel visible sur la fiche,
 * informations à copier, prestation et lieu accordés à l'animal, e-mail de
 * déplacement au choix, accueil au doigt avec le planning du jour, horaires
 * proposés à égalité et visibles un par un dans l'agenda.
 *
 * Fiches et rendez-vous de test, supprimés à la fin.
 */
const CLIENT = "e2e-retours-client";
const HORSE = "e2e-retours-cheval";
const CAT = "e2e-retours-chat";
const APPOINTMENT = "e2e-retours-rdv";
const REQUEST = "e2e-retours-demande";
const SERVICE = "e2e-retours-equine";

function mondayAhead(): string {
  const day = new Date(Date.now() + 21 * 24 * 3600_000);
  day.setUTCDate(day.getUTCDate() + ((1 - day.getUTCDay() + 7) % 7));
  return day.toISOString().slice(0, 10);
}
const DAY = mondayAhead();
const plus = (days: number) => new Date(new Date(`${DAY}T12:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

// Les prestations d'exemple pour chevaux, mises de côté : la nôtre, à domicile seulement, est la seule.
let setAside: Array<{ id: string; animals: string[] }> = [];

async function cleanup() {
  for (const service of setAside) await sql`UPDATE "Service" SET animals = ${service.animals} WHERE id = ${service.id}`;
  setAside = [];
  await sql`DELETE FROM "Service" WHERE id = ${SERVICE}`;
  await sql`DELETE FROM "Reminder" WHERE "clientId" = ${CLIENT}`;
  await sql`DELETE FROM "Appointment" WHERE id = ANY(${[APPOINTMENT, REQUEST]}) OR "clientId" = ${CLIENT}`;
  await sql`DELETE FROM "Animal" WHERE "clientId" = ${CLIENT}`;
  await sql`DELETE FROM "Client" WHERE id = ${CLIENT}`;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await cleanup();
  const equine = await sql`SELECT id, animals FROM "Service" WHERE 'Cheval' = ANY(animals) AND "organizationId" = 'org-1002-pattes'`;
  setAside = equine.map((row) => ({ id: row.id as string, animals: row.animals as string[] }));
  for (const service of setAside) await sql`UPDATE "Service" SET animals = ${service.animals.filter((animal) => animal !== "Cheval")} WHERE id = ${service.id}`;
  await sql`INSERT INTO "Service" (id, name, description, duration, animals, "cabinetEnabled", "cabinetPrice", "homeEnabled", "homePrice", "suggestedReminder")
    VALUES (${SERVICE}, 'Séance équine e2e', '', 75, ${["Cheval"]}, false, 0, true, 91, '')`;
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${CLIENT}, 'Rosalie', 'Retours', '06 12 34 56 78', 'rosalie.retours@example.test', 'Rouen', '1 rue du Test, 76000 Rouen', now())`;
  for (const [id, name, species] of [[CAT, "Moustache", "Chat"], [HORSE, "Tornade", "Cheval"]]) {
    await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${id}, ${CLIENT}, ${name}, ${species}, '', '', '', '', '', '', '', '', '', '', now())`;
  }
});
test.afterAll(cleanup);

test("un rappel programmé depuis la fiche s'y voit aussitôt", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dashboard/clients/${CLIENT}?animal=${HORSE}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Programmer un rappel" }).first().click();
  const dialog = page.getByRole("dialog").last();
  await dialog.locator("input[type='date']").fill(plus(30));
  await dialog.getByRole("button", { name: /Programmer|Enregistrer/ }).last().click();
  const expected = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${plus(30)}T12:00:00`));
  await expect(page.getByText(`Prévu le ${expected}`)).toBeVisible();
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByText(`Prévu le ${expected}`)).toBeVisible();
});

test("chaque information de la fiche se copie", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dashboard/clients/${CLIENT}`, { waitUntil: "networkidle" });
  for (const [label, value] of [["le téléphone", "06 12 34 56 78"], ["l’email", "rosalie.retours@example.test"], ["l’adresse", "1 rue du Test"]]) {
    const copy = page.getByRole("button", { name: `Copier ${label}` }).filter({ visible: true }).first();
    await copy.hover();
    await expect(copy).toHaveCSS("opacity", "1");
    await copy.click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(value);
  }
});

test("l'animal choisi amène sa prestation, et le lieu possible", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dashboard/clients/${CLIENT}?animal=${CAT}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nouveau rendez-vous" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nouveau rendez-vous" });
  const service = dialog.locator("select").first();
  const cabinet = dialog.getByRole("button", { name: "Cabinet", exact: true });
  await cabinet.click();
  await expect(service).not.toHaveValue("Séance équine e2e");
  const pick = async (name: string) => dialog.locator("label", { hasText: name }).click();

  await pick("Tornade");
  await pick("Moustache");
  await expect(service).toHaveValue("Séance équine e2e");
  await expect(cabinet).toBeDisabled();
  await expect(dialog.getByText("« Séance équine e2e » se fait seulement à domicile.")).toBeVisible();

  // Retour au chat : une autre prestation, et le cabinet choisi au départ.
  await pick("Moustache");
  await pick("Tornade");
  await expect(service).not.toHaveValue("Séance équine e2e");
  await expect(cabinet).toHaveAttribute("aria-pressed", "true");
});

test("déplacer un rendez-vous demande s'il faut prévenir le client", async ({ page }) => {
  await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientId", "clientName", "animalId", "animalName", "animalSpecies", "serviceName", mode, location, price, status, notes, "updatedAt")
    VALUES (${APPOINTMENT}, ${`${DAY}T00:00:00.000Z`}, '10:00', 60, ${CLIENT}, 'Rosalie Retours', ${CAT}, 'Moustache', 'Chat', 'Séance', 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now())`;
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/dashboard/agenda?date=${DAY}`, { waitUntil: "networkidle" });
  const card = page.locator("[data-testid='agenda-event'][aria-label*='Moustache']");
  await card.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await card.click();
  const sheet = page.getByRole("dialog", { name: "Rendez-vous de Moustache" });
  await sheet.getByRole("button", { name: "Déplacer" }).click();
  await sheet.getByLabel("Heure").fill("11:30");
  await sheet.getByRole("button", { name: "Enregistrer les modifications" }).click();
  const question = page.getByRole("dialog", { name: "Déplacer ce rendez-vous ?" });
  await expect(question.getByRole("button", { name: "Déplacer et prévenir par e-mail" })).toBeVisible();
  await question.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(question).toBeHidden();
  expect((await sql`SELECT start FROM "Appointment" WHERE id = ${APPOINTMENT}`)[0].start).toBe("10:00");
  await sheet.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await question.getByRole("button", { name: "Déplacer sans e-mail" }).click();
  await expect.poll(async () => (await sql`SELECT start FROM "Appointment" WHERE id = ${APPOINTMENT}`)[0].start).toBe("11:30");
});

async function insertRequest() {
  await sql`DELETE FROM "Appointment" WHERE id = ${REQUEST}`;
  await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "animalSpecies", "serviceName", mode, location, price, status, notes, "updatedAt")
    VALUES (${REQUEST}, ${`${plus(1)}T00:00:00.000Z`}, '10:00', 45, 'Tom Troischoix', 'Trio', 'Chien', 'Séance', 'CABINET', 'Cabinet', 60, 'PENDING', '', now())`;
  for (const [rank, date, start] of [[1, plus(1), "10:00"], [2, plus(2), "11:00"], [3, plus(8), "14:00"]] as const) {
    await sql`INSERT INTO "AppointmentSlotOption" (id, "appointmentId", date, start, rank) VALUES (${`${REQUEST}-${rank}`}, ${REQUEST}, ${`${date}T00:00:00.000Z`}, ${start}, ${rank})`;
  }
}

async function openRequest(page: Page) {
  await page.goto(`/dashboard/agenda?rdv=${REQUEST}`, { waitUntil: "networkidle" });
  await page.locator("[data-option='1/3'][aria-label*='Trio'], [data-option='1/3']").first().click();
  return page.getByRole("region", { name: "Horaires proposés pour Trio" });
}

test("trois horaires proposés : boutons identiques, chacun visible dans l'agenda", async ({ page }) => {
  await insertRequest();
  await page.setViewportSize({ width: 1440, height: 900 });
  const choices = await openRequest(page);
  const retain = choices.getByRole("button", { name: /^Retenir le/ });
  await expect(retain).toHaveCount(3);
  await page.mouse.move(5, 5);
  const looks = await retain.evaluateAll((buttons) => buttons.map((button) => { const style = getComputedStyle(button); return `${style.backgroundColor} ${style.color}`; }));
  expect(new Set(looks).size, "aucun horaire mis en avant").toBe(1);

  // Le 3e est la semaine d'après : l'agenda s'y place et l'entoure, lui seul.
  await choices.getByRole("button", { name: /^Voir sur l’agenda : 3e choix/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const bar = page.getByTestId("agenda-focus-bar");
  await expect(bar).toContainText("choix 3 sur 3");
  await expect(page.locator("[data-option='3/3'][aria-current='true']")).toBeVisible();
  // D'un horaire à l'autre, sans revenir à la demande.
  await bar.getByRole("button", { name: /^2e choix/ }).click();
  await expect(bar).toContainText("choix 2 sur 3");
  await expect(page.locator("[data-option='2/3'][aria-current='true']")).toBeVisible();
});

test.describe("tablette au doigt", () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });

  test("l'accueil garde le planning du jour, sans trou ni débordement", async ({ page }) => {
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const overview = page.getByTestId("dashboard-handheld");
    await expect(overview.getByRole("heading", { name: /Planning du jour/ })).toBeVisible();
    await expect(overview.getByRole("link", { name: /agenda/i })).toBeVisible();
    // Chaque rangée va d'un bord à l'autre.
    const uneven = await overview.evaluate((grid) => {
      const right = grid.getBoundingClientRect().right;
      const rows = new Map<number, number>();
      for (const child of grid.children) { const box = child.getBoundingClientRect(); if (box.width) rows.set(Math.round(box.top), Math.max(rows.get(Math.round(box.top)) ?? 0, box.right)); }
      return [...rows.values()].filter((edge) => right - edge > 2).length;
    });
    expect(uneven).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("la fenêtre de rendez-vous reste fixe quand son contenu change", async ({ page }) => {
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    // Depuis le « + » : le formulaire s'ouvre vide, puis grandit avec le client.
    await page.getByRole("button", { name: /^Actions rapides/ }).tap();
    await page.getByRole("menuitem", { name: /^Nouveau rendez-vous/ }).tap();
    const dialog = page.getByRole("dialog", { name: "Nouveau rendez-vous" });
    const heading = dialog.getByRole("heading", { name: "Nouveau rendez-vous" });
    await expect(heading).toBeVisible();
    await page.waitForTimeout(400);
    const before = (await heading.boundingBox())!;
    await dialog.locator("input").first().fill("Rosalie");
    await dialog.getByRole("option", { name: /Rosalie/ }).or(dialog.getByRole("button", { name: /Rosalie/ })).first().tap();
    await dialog.locator("label", { hasText: "Tornade" }).tap();
    await page.waitForTimeout(300);
    const after = (await heading.boundingBox())!;
    expect(Math.abs(after.y - before.y)).toBeLessThan(1);
    expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  });

  test("« Bloquer un créneau » : champs assez grands pour ne pas faire zoomer l'iPad, sans chevauchement", async ({ page }) => {
    await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Actions rapides/ }).tap();
    await page.getByRole("menuitem", { name: /^Bloquer/ }).tap();
    const fields = page.getByRole("dialog", { name: "Bloquer un créneau" }).locator("input");
    await expect(fields).toHaveCount(4);
    const boxes = await fields.evaluateAll((inputs) => inputs.map((input) => { const { left, right, top, bottom } = input.getBoundingClientRect(); return { left, right, top, bottom, size: parseFloat(getComputedStyle(input).fontSize), native: getComputedStyle(input).appearance, type: (input as HTMLInputElement).type }; }));
    for (const box of boxes) {
      expect(box.size).toBeGreaterThanOrEqual(16);
      if (box.type === "date" || box.type === "time") expect(box.native, "la largeur propre à l'iPad est retirée").toBe("none");
    }
    for (const [index, first] of boxes.entries()) for (const second of boxes.slice(index + 1)) {
      expect(first.right <= second.left || second.right <= first.left || first.bottom <= second.top || second.bottom <= first.top).toBe(true);
    }
  });
});
