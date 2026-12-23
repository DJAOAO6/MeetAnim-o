import { config } from "dotenv";
import { expect, test, type Page } from "@playwright/test";
import { neon } from "./helpers/sql";
import { openAppointmentsManager } from "./helpers/floating-actions";

/**
 * Fenêtre « Gestion des rendez-vous » (chantier 8, phase 2, maquettes 1, 3,
 * 4, 6, 8) : bloc « À traiter », liste par jour, fiche à la demande.
 * Toutes les données portent le mot « Gestiontest » : la recherche les isole
 * de celles des autres tests.
 */
config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);
const P = "e2e-mgr-";
const TAG = "Gestiontest";

function day(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Row = { id: string; client: string; animal: string; date: string; start: string; status: string };
const LONG_CLIENT = `Marie-Bernadette ${TAG} de La Rochefoucauld`;
const rows: Row[] = [
  { id: "multi", client: LONG_CLIENT, animal: "Spirit", date: day(1), start: "08:00", status: "PENDING" },
  { id: "far", client: `Marie ${TAG}`, animal: "Lointaine", date: day(40), start: "10:00", status: "PENDING" },
  { id: "soon", client: `Simone ${TAG}`, animal: "Élodie", date: day(2), start: "17:00", status: "PENDING" },
  { id: "confirmed", client: `Primerose ${TAG}`, animal: "Andoche", date: day(1), start: "11:00", status: "CONFIRMED" },
  { id: "done-late", client: `Géraud ${TAG}`, animal: "Gaston", date: day(-3), start: "15:30", status: "COMPLETED" },
  { id: "done-early", client: `Camille ${TAG}`, animal: "Néo", date: day(-3), start: "09:00", status: "CANCELLED" },
  { id: "recent", client: `Séverine ${TAG}`, animal: "Juste", date: day(-1), start: "10:00", status: "COMPLETED" },
];

async function cleanup() {
  await sql`DELETE FROM "AppointmentSlotOption" WHERE "appointmentId" LIKE ${P + "%"}`;
  await sql`DELETE FROM "Appointment" WHERE id LIKE ${P + "%"}`;
}

test.describe.configure({ mode: "serial" });

// Recréées avant chaque test : une spec voisine qui tourne en parallèle
// (appointment-requests-cancel) refuse « la première demande » de la liste,
// qui peut être l'une des nôtres.
test.beforeEach(async () => {
  await cleanup();
  for (const row of rows) {
    await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "serviceName", mode, location, price, status, notes, "createdAt", "updatedAt")
      VALUES (${P + row.id}, ${`${row.date}T00:00:00.000Z`}, ${row.start}, 60, ${row.client}, ${row.animal}, 'Ostéopathie', 'CABINET', 'Cabinet', 60, ${row.status}, '', now(), now())`;
  }
  for (const [index, offset] of [1, 2, 3].entries()) {
    await sql`INSERT INTO "AppointmentSlotOption" (id, "appointmentId", date, start, rank) VALUES (${`${P}multi-${index}`}, ${P + "multi"}, ${`${day(offset)}T00:00:00.000Z`}, '08:00', ${index + 1})`;
  }
});

test.afterAll(cleanup);

async function open(page: Page, width: number, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await openAppointmentsManager(page);
  const dialog = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("searchbox", { name: /rechercher un client/i }).fill(TAG);
  return dialog;
}

const row = (dialog: ReturnType<Page["getByRole"]>, id: string) => dialog.locator(`[data-appointment-id="${P + id}"]`);

async function offscreenButtons(page: Page) {
  return page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')]
      .filter((button) => {
        const box = button.getBoundingClientRect();
        return box.width > 0 && (box.right > dialog.right + 1 || box.left < dialog.left - 1 || button.scrollWidth > button.clientWidth + 1);
      })
      .map((button) => (button.getAttribute("aria-label") ?? button.textContent ?? "").trim().slice(0, 50));
  });
}

test("ouverture : pas de fiche, le bloc compte les demandes, même lointaines", async ({ page }) => {
  const dialog = await open(page, 1440);
  await expect(dialog.locator("aside")).toHaveCount(0);
  await expect(dialog.getByTestId("manager-requests-count")).toHaveText("3");
  // Une demande dans 40 jours est là dès l'ouverture.
  await expect(row(dialog, "far")).toBeVisible();
  // Les demandes ne sont pas répétées dans la liste ; le confirmé, si.
  await expect(row(dialog, "confirmed")).toContainText("Confirmé");
});

for (const width of [1440, 1366]) {
  test(`${width} px : nom complet, aucun bouton hors de la fenêtre ni coupé`, async ({ page }) => {
    const dialog = await open(page, width);
    await expect(row(dialog, "multi")).toContainText(LONG_CLIENT);
    expect(await offscreenButtons(page)).toEqual([]);
    await row(dialog, "confirmed").locator("[data-row-button]").click();
    await expect(dialog.locator("aside")).toBeVisible();
    expect(await offscreenButtons(page)).toEqual([]);
  });
}

test("clic sur une ligne, croix, Échap : la fiche s'ouvre et se ferme, le focus revient", async ({ page }) => {
  const dialog = await open(page, 1440);
  const line = row(dialog, "confirmed").locator("[data-row-button]");
  await line.click();
  const sheet = dialog.locator("aside");
  await expect(sheet).toContainText("Andoche");
  // Recliquer la ligne sélectionnée ne ferme pas.
  await line.click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Fermer" }).click();
  await expect(sheet).toHaveCount(0);

  await line.click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet, "Échap ferme d'abord la fiche").toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(line).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog, "puis la fenêtre").toHaveCount(0);
});

test("demande à trois horaires : le nom reste visible, « Choisir l’horaire » ouvre la fiche avec les horaires", async ({ page }) => {
  const dialog = await open(page, 1366);
  const multi = row(dialog, "multi");
  await expect(multi.getByText("Spirit", { exact: true }).first()).toBeVisible();
  await expect(multi).toContainText("3 horaires proposés");
  await multi.getByRole("button", { name: /^Choisir l’horaire/ }).click();
  await expect(dialog.locator("aside").getByRole("button", { name: /^Retenir/ }).first()).toBeVisible();
});

test("Historique : jours du plus récent au plus ancien, heures croissantes, annulé barré, sans demandes", async ({ page }) => {
  const dialog = await open(page, 1440);
  await dialog.getByRole("button", { name: "Historique" }).click();
  await expect(dialog.getByRole("button", { name: "Historique" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByTestId("manager-requests")).toHaveCount(0);
  const ids = await dialog.locator("[data-appointment-id]").evaluateAll((elements) => elements.map((element) => element.getAttribute("data-appointment-id")));
  expect(ids).toEqual([`${P}recent`, `${P}done-early`, `${P}done-late`]);
  const struck = await row(dialog, "done-early").locator("[data-row-button] > span").first().evaluate((element) => getComputedStyle(element).textDecorationLine);
  expect(struck).toContain("line-through");
  await expect(row(dialog, "done-early")).toContainText("Annulé");
});

test("390 px : pas de bloc vide avant la liste, la fiche à l'écran, retour à la liste", async ({ page }) => {
  const dialog = await open(page, 390, 844);
  const first = dialog.locator("[data-appointment-id]").first();
  await expect(first).toBeInViewport();
  await row(dialog, "confirmed").locator("[data-row-button]").click();
  const sheet = dialog.locator("aside");
  await expect(sheet.getByRole("heading", { name: "Andoche" })).toBeInViewport();
  await expect(sheet.getByRole("button", { name: "Marquer comme terminé" })).toBeInViewport();
  await sheet.getByRole("button", { name: "Retour à la liste" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(row(dialog, "confirmed")).toBeVisible();
});

for (const width of [1440, 390]) {
  test(`${width === 390 ? "depuis le « + »" : "depuis la cloche"} (${width} px) : la demande dans 40 jours est ouverte, à l'écran, entourée`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const dialog = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
    if (width === 390) {
      // Au doigt, la cloche ne répète pas les demandes (chantier téléphone,
      // lot 2) : elles s'ouvrent par le « + », derrière « Voir les N autres ».
      await openAppointmentsManager(page);
      const more = dialog.getByRole("button", { name: /^Voir (les \d+ autres demandes|l’autre demande)$/ });
      if (await more.count()) await more.click();
      await row(dialog, "far").locator("[data-row-button]").click();
    } else {
      await page.getByRole("button", { name: /^Notifications/ }).first().click();
      await page.getByRole("button", { name: "Masquer la notification de Lointaine" }).locator("xpath=ancestor::li[1]").getByRole("button", { name: "Détails" }).click();
    }
    const sheet = dialog.locator("aside");
    await expect(sheet.getByRole("heading", { name: "Lointaine" })).toBeInViewport();
    if (width >= 1100) {
      // La ligne, derrière « Voir les N autres » s'il le faut, vient au centre.
      await expect(row(dialog, "far").locator("[data-row-button]")).toHaveAttribute("aria-current", "true");
      await expect(row(dialog, "far")).toBeInViewport();
    } else {
      // Téléphone : la fiche couvre la liste ; en revenant, la ligne est là.
      await sheet.getByRole("button", { name: "Retour à la liste" }).click();
      await expect(row(dialog, "far")).toBeInViewport();
    }
  });
}

test("textes : jamais « 14h00 », jamais de majuscule par CSS", async ({ page }) => {
  const dialog = await open(page, 1440);
  await row(dialog, "confirmed").locator("[data-row-button]").click();
  const { h00, capitalized } = await page.evaluate(() => {
    const element = document.querySelector('[role="dialog"]')!;
    return {
      h00: /\b\d{1,2}h\d{2}\b/.test(element.textContent ?? ""),
      capitalized: [...element.querySelectorAll("*")].filter((node) => getComputedStyle(node).textTransform === "capitalize").length,
    };
  });
  expect(h00).toBe(false);
  expect(capitalized).toBe(0);
});

// Phase 4 : « Voir sur l'agenda » (maquettes 5 et 9).
const focusBar = (page: Page) => page.getByRole("region", { name: /^Rendez-vous affiché/ });
const currentCard = (page: Page) => page.locator('[data-testid="agenda-event"][aria-current="true"]');

test("Voir sur l’agenda : bonne semaine, rendez-vous entouré, barre ; Retour à la liste ; changer de semaine retire la barre", async ({ page }) => {
  const dialog = await open(page, 1440);
  await row(dialog, "confirmed").getByRole("button", { name: /^Voir sur l’agenda/ }).click();
  await expect(dialog).toHaveCount(0);
  await page.waitForURL(`**/dashboard/agenda?rdv=${P}confirmed`);

  await expect(focusBar(page)).toContainText(`Andoche · Primerose ${TAG}`);
  await expect(focusBar(page)).toContainText("11:00 – 12:00");
  await expect(focusBar(page)).toContainText("Confirmé");
  await expect(currentCard(page)).toHaveCount(1);
  await expect(currentCard(page)).toContainText("Andoche");
  await expect(currentCard(page)).toBeInViewport();
  await expect(currentCard(page)).toBeFocused();

  await focusBar(page).getByRole("button", { name: "Retour à la liste" }).click();
  const back = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
  await expect(back.locator("aside")).toContainText("Andoche");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(back).toHaveCount(0);
  // La barre et l'anneau restent tant que l'adresse porte le rendez-vous.
  await expect(focusBar(page)).toBeVisible();
  await expect(currentCard(page)).toHaveCount(1);

  await page.getByRole("button", { name: "Afficher la semaine suivante" }).click();
  await expect(focusBar(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/rdv=/);
  await expect(currentCard(page)).toHaveCount(0);
});

test("demande à trois horaires : seul le premier horaire est entouré", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dashboard/agenda?rdv=${P}multi`, { waitUntil: "networkidle" });
  await expect(focusBar(page)).toContainText("choix 1 sur 3");
  await expect(currentCard(page)).toHaveCount(1);
  await expect(currentCard(page)).toHaveAttribute("data-option", "1/3");
});

test("390 px : vue Jour sur le rendez-vous, barre au-dessus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/dashboard/agenda?rdv=${P}far`, { waitUntil: "networkidle" });
  await expect(focusBar(page)).toContainText(`Lointaine · Marie ${TAG}`);
  await expect(currentCard(page)).toBeInViewport();
  // Les vues sont dans leur feuille au téléphone (chantier téléphone, lot 2).
  await page.getByRole("button", { name: "Vues et affichage de l’agenda" }).click();
  await expect(page.getByRole("button", { name: "Jour", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("rendez-vous introuvable : message, l’adresse se nettoie, aucune erreur", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/dashboard/agenda?rdv=${P}inconnu`, { waitUntil: "networkidle" });
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Ce rendez-vous n’existe plus." })).toBeVisible();
  await expect(page).not.toHaveURL(/rdv=/);
  await expect(focusBar(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("photo de l’animal : affichée dans la liste, adresse réservée à l’espace connecté", async ({ page, browser }) => {
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
  const clientId = `${P}photo-client`;
  const animalId = `${P}photo-animal`;
  await sql`DELETE FROM "Animal" WHERE id = ${animalId}`;
  await sql`DELETE FROM "Client" WHERE id = ${clientId}`;
  await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${clientId}, 'Pia', ${TAG}, '', '', '', '', now())`;
  await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, photo, "updatedAt") VALUES (${animalId}, ${clientId}, 'Photogénique', 'Chien', '', '', '', '', '', '', '', '', '', '', ${png}, now())`;
  await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientId", "clientName", "animalId", "animalName", "serviceName", mode, location, price, status, notes, "createdAt", "updatedAt")
    VALUES (${P + "photo"}, ${`${day(1)}T00:00:00.000Z`}, '13:00', 60, ${clientId}, ${`Pia ${TAG}`}, ${animalId}, 'Photogénique', 'Ostéopathie', 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now())`;
  try {
    const dialog = await open(page, 1280);
    const photo = row(dialog, "photo").locator("img");
    await expect(photo).toHaveAttribute("src", new RegExp(`/api/animals/${animalId}/photo\\?v=\\d+`));
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
    // Un animal sans photo garde son pictogramme.
    await expect(row(dialog, "confirmed").locator("img")).toHaveCount(0);

    const src = (await photo.getAttribute("src"))!;
    const response = await page.request.get(src);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/png");
    expect(response.headers()["cache-control"]).toContain("private");

    const anonymous = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    expect((await anonymous.request.get(new URL(src, page.url()).toString())).status()).toBe(404);
    await anonymous.close();
    expect((await page.request.get("/api/animals/inconnu/photo")).status()).toBe(404);
  } finally {
    await sql`DELETE FROM "Appointment" WHERE id = ${P + "photo"}`;
    await sql`DELETE FROM "Animal" WHERE id = ${animalId}`;
    await sql`DELETE FROM "Client" WHERE id = ${clientId}`;
  }
});

test("panneau des demandes ouvert : la barre du haut et le bouton flottant ne bougent pas", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto(`/dashboard/agenda?date=${day(1)}`, { waitUntil: "networkidle" });
  const topBar = page.locator(".dashboard-top-bar");
  const boxes = async () => {
    const bar = await topBar.boundingBox();
    const fab = await page.locator("[data-floating-mobile]").boundingBox();
    return { barLeft: bar?.x, barRight: (bar?.x ?? 0) + (bar?.width ?? 0), fabRight: fab ? fab.x + fab.width : null };
  };
  const before = await boxes();
  await page.getByRole("button", { name: /demandes? à traiter/ }).first().click();
  await expect(page.getByRole("dialog", { name: "Demandes à traiter" })).toBeVisible();
  expect(await boxes()).toEqual(before);
});
