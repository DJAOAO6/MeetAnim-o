import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";
import { openAppointmentsManager } from "./helpers/floating-actions";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Annuler un rendez-vous depuis l'agenda, et répondre aux demandes depuis la
 * gestion des rendez-vous. Chaque essai remet les statuts touchés comme
 * avant.
 */
test.describe.configure({ mode: "serial" });

// Heure prise côté base : « updatedAt » est un horodatage sans fuseau, et
// une date JavaScript comparée à lui décalait la fenêtre de deux heures —
// rien n'était retrouvé, donc rien n'était remis en état.
let startedAt = "";
const touched = new Map<string, string>();

// Une demande en attente, dimanche de cette semaine (le filtre par défaut de
// la gestion des rendez-vous) : il en faut une, quel que soit l'état de la base (TEST-01).
const REQUEST_ID = `e2e-demande-${Date.now()}`;
test.beforeAll(async () => {
  const [day] = await sql`SELECT to_char(date_trunc('week', (now() AT TIME ZONE 'Europe/Paris')::date) + interval '6 days', 'YYYY-MM-DD') AS d`;
  await sql`
    INSERT INTO "Appointment" (id, "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "updatedAt")
    VALUES (${REQUEST_ID}, 'Client E2E-Demande', 'Requeste', 'Ostéopathie', ${day.d}::date, '19:30', 30, 'CABINET', 'Cabinet', 0, 'PENDING', '', now())`;
});
test.afterAll(async () => {
  await sql`DELETE FROM "Appointment" WHERE id = ${REQUEST_ID}`;
});

test.beforeEach(async () => {
  const [row] = await sql`SELECT to_char(now() AT TIME ZONE 'UTC' - interval '1 second', 'YYYY-MM-DD HH24:MI:SS.MS') AS t`;
  startedAt = row.t;
});
test.afterEach(async () => {
  for (const [id, status] of touched) await sql`UPDATE "Appointment" SET status = ${status}::"AppointmentStatus" WHERE id = ${id}`;
  touched.clear();
});

async function remember(previousStatus: string) {
  const rows = await sql`SELECT id FROM "Appointment" WHERE status = 'CANCELLED' AND "updatedAt" >= ${startedAt}::timestamp`;
  for (const row of rows) touched.set(row.id, previousStatus);
}

test("depuis l'agenda : « Annuler le rendez-vous » libère le créneau et ferme la fiche", async ({ page }) => {
  // Son propre rendez-vous confirmé, lundi de la semaine affichée à 20 h :
  // le test supposait qu'il en existait un dans la base (TEST-01).
  const animal = `Annulo${Date.now()}`;
  const [monday] = await sql`SELECT to_char(date_trunc('week', (now() AT TIME ZONE 'Europe/Paris')::date), 'YYYY-MM-DD') AS d`;
  await sql`
    INSERT INTO "Appointment" (id, "clientName", "animalName", "serviceName", date, start, duration, mode, location, price, status, notes, "updatedAt")
    VALUES (${`e2e-annulation-${animal}`}, 'Client E2E-Annulation', ${animal}, 'Ostéopathie', ${monday.d}::date, '20:00', 30, 'CABINET', 'Cabinet', 0, 'CONFIRMED', '', now())`;
  try {
    await cancelFromAgenda(page, animal);
  } finally {
    await sql`DELETE FROM "Appointment" WHERE id = ${`e2e-annulation-${animal}`}`;
    touched.delete(`e2e-annulation-${animal}`);
  }
});

async function cancelFromAgenda(page: import("./helpers/test").Page, animal: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  // Un rendez-vous confirmé : un rendez-vous terminé ne s'annule plus.
  const cards = page.locator(`[data-testid='agenda-event'][aria-label^='Ouvrir le rendez-vous d'][aria-label*="${animal}"]`);
  const sheet = page.getByRole("dialog").first();
  const cancel = sheet.getByRole("button", { name: "Annuler le rendez-vous" });
  let label = "";
  for (let index = 0; index < (await cards.count()) && !label; index += 1) {
    const card = cards.nth(index);
    await card.scrollIntoViewIfNeeded();
    const box = (await card.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(sheet).toBeVisible();
    if (await cancel.count()) label = (await card.getAttribute("aria-label"))!;
    else { await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); }
  }
  expect(label, "un rendez-vous confirmé dans la semaine").not.toBe("");
  await cancel.click();
  const confirm = page.getByRole("dialog", { name: "Annuler ce rendez-vous ?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Annuler le rendez-vous" }).click();

  await expect(page.getByText("Rendez-vous annulé — le créneau est de nouveau libre.")).toBeVisible();
  await remember("CONFIRMED");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(`[data-testid='agenda-event'][aria-label="${label}"]`), "la carte a quitté l'agenda").toHaveCount(0);
}

test("gestion des rendez-vous : une demande se refuse d'un clic, et un rendez-vous annulé garde un menu lisible", async ({ page }) => {
  await page.setViewportSize({ width: 1336, height: 760 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await openAppointmentsManager(page);
  const dialog = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
  await expect(dialog).toBeVisible();

  const decline = dialog.getByRole("button", { name: /^Refuser la demande d/ }).first();
  await expect(decline, "une demande en attente porte ses actions").toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Accepter la demande d/ }).first()).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Proposer un autre horaire/ }).first()).toBeVisible();
  await decline.click();
  // Action importante : elle se confirme (décembre 2026).
  await page.getByRole("dialog", { name: "Refuser cette demande ?" }).getByRole("button", { name: "Refuser la demande", exact: true }).click();
  await expect(page.getByText("Demande refusée — le créneau est de nouveau libre.")).toBeVisible();
  await remember("PENDING");

  // Ligne annulée (Historique, chantier 8) : aucune transparence, ni sur la
  // ligne ni sur le menu « ⋯ » de sa fiche.
  await dialog.getByRole("button", { name: "Historique" }).click();
  const cancelledRow = dialog.locator("li").filter({ hasText: "Annulé" }).first();
  await expect(cancelledRow).toBeVisible();
  await cancelledRow.locator("[data-row-button]").click();
  await dialog.locator("aside").getByRole("button", { name: /^Plus d’actions/ }).click();
  const menu = dialog.locator("aside").getByRole("menu");
  await expect(menu).toBeVisible();
  // Une fois l'animation d'ouverture jouée (fondu, globals.css .anim-pop).
  await menu.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
  await menu.evaluate((element) => Promise.all((element.parentElement?.getAnimations() ?? []).map((animation) => animation.finished)));
  const opacity = await menu.evaluate((element) => {
    let value = 1;
    for (let node: Element | null = element; node; node = node.parentElement) value *= Number(getComputedStyle(node).opacity);
    return value;
  });
  expect(opacity).toBe(1);
});
