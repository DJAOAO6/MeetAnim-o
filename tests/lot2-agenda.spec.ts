import { expect, test } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Lot 2 du cahier des charges V3 (maquette validée par Loïc le 7 décembre
 * 2026) — fiche d'un rendez-vous ouverte depuis l'agenda. Captures dans
 * test-results/lot2.
 */
const shot = (name: string) => ({ path: `test-results/lot2/${name}.png` });
const stamp = Date.now();
const PENDING = `e2e-lot2-attente-${stamp}`;
const CONFIRMED = `e2e-lot2-confirme-${stamp}`;

test.beforeAll(async () => {
  const [monday] = await sql`SELECT to_char(date_trunc('week', (now() AT TIME ZONE 'Europe/Paris')::date), 'YYYY-MM-DD') AS d`;
  // Le rendez-vous confirmé est aujourd'hui : il doit aussi paraître dans le planning du jour de l'accueil.
  const [today] = await sql`SELECT to_char((now() AT TIME ZONE 'Europe/Paris')::date, 'YYYY-MM-DD') AS d`;
  await sql`
    INSERT INTO "Appointment" (id, "clientName", "animalName", "animalSpecies", "serviceName", date, start, duration, mode, location, price, status, notes, "updatedAt")
    VALUES
      (${PENDING}, ${`Martin ${stamp}`}, 'Filou', 'Chien', 'Ostéopathie canine', ${monday.d}::date, '10:00', 45, 'CABINET', 'Cabinet', 60, 'PENDING', 'Lombaire', now()),
      (${CONFIRMED}, ${`Durand ${stamp}`}, 'Moka', 'Chat', 'Ostéopathie féline', ${today.d}::date, '11:00', 60, 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now())`;
});
test.afterAll(async () => {
  await sql`DELETE FROM "Appointment" WHERE id IN (${PENDING}, ${CONFIRMED})`;
});

async function openCard(page: import("@playwright/test").Page, animal: string) {
  await page.goto("/dashboard/agenda?view=week", { waitUntil: "networkidle" });
  const card = page.locator(`[data-testid='agenda-event'][aria-label*="${animal}"]`).first();
  await card.scrollIntoViewIfNeeded();
  await page.screenshot(shot("agenda-semaine"));
  await card.click();
  return page.getByRole("dialog").first();
}

test("créneau en attente : Accepter en premier, Proposer un autre horaire et Refuser", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const sheet = await openCard(page, `Martin ${stamp}`);
  await expect(sheet.getByRole("button", { name: "Accepter la demande" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Proposer un autre horaire" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Refuser la demande" })).toBeVisible();
  await sheet.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  await sheet.screenshot(shot("fiche-attente"));
  await page.screenshot(shot("fiche-panneau"));
});

test("rendez-vous confirmé : Marquer comme terminé en premier", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const sheet = await openCard(page, `Durand ${stamp}`);
  await expect(sheet.getByRole("button", { name: "Marquer comme terminé" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Modifier" })).toBeVisible();
  await sheet.screenshot(shot("fiche-confirme"));
});

test("l'espèce se lit sur l'agenda et le planning du jour", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda?view=week", { waitUntil: "networkidle" });
  const card = page.locator(`[data-testid='agenda-event'][aria-label*="Durand ${stamp}"]`).first();
  await expect(card).toContainText("Moka · Chat");
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  const row = page.getByRole("button", { name: /Voir le rendez-vous de Moka \(chat\)/ }).first();
  await expect(row).toBeVisible();
  await page.screenshot(shot("planning-du-jour"));
});

test("panneau des demandes : une carte par demande", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/agenda?view=week", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /demandes? à traiter/ }).first().click();
  const panel = page.getByRole("dialog", { name: "Demandes à traiter" });
  await expect(panel.getByRole("button", { name: "Accepter" }).first()).toBeVisible();
  await panel.screenshot(shot("panneau-demandes"));

  // Accepter demande une confirmation ; « Revenir » ne change rien.
  await panel.locator("li").filter({ hasText: `Martin ${stamp}` }).getByRole("button", { name: "Accepter" }).click();
  const confirm = page.getByRole("dialog", { name: "Accepter cette demande ?" });
  await expect(confirm).toContainText("Filou (Martin");
  await page.screenshot(shot("confirmation-accepter"));
  await confirm.getByRole("button", { name: "Revenir" }).click();
  await expect(confirm).toHaveCount(0);
  const [row] = await sql`SELECT status::text AS status FROM "Appointment" WHERE id = ${PENDING}`;
  expect(row.status).toBe("PENDING");
});

test.describe("accueil : Disponibilités du jour", () => {
  test.describe.configure({ mode: "serial" });
  let original: { cabinetAvailable: boolean; homeAvailable: boolean; practiceMode: string } | undefined;
  test.beforeAll(async () => {
    const [row] = await sql`SELECT "cabinetAvailable", "homeAvailable", "practiceMode"::text AS "practiceMode" FROM "BusinessProfile" WHERE "organizationId" = 'org-1002-pattes'`;
    original = row as typeof original;
  });
  test.afterAll(async () => {
    if (original) await sql`UPDATE "BusinessProfile" SET "cabinetAvailable" = ${original.cabinetAvailable}, "homeAvailable" = ${original.homeAvailable}, "practiceMode" = ${original.practiceMode}::"PracticeMode" WHERE "organizationId" = 'org-1002-pattes'`;
  });

  for (const [cabinet, home, name] of [[true, false, "cabinet-ouvert-domicile-ferme"], [false, true, "cabinet-ferme-domicile-ouvert"]] as const) {
    for (const [width, height] of [[1440, 900], [390, 844]] as const) {
      test(`${name} (${width}px)`, async ({ page }) => {
        await sql`UPDATE "BusinessProfile" SET "cabinetAvailable" = ${cabinet}, "homeAvailable" = ${home}, "practiceMode" = 'BOTH' WHERE "organizationId" = 'org-1002-pattes'`;
        await page.setViewportSize({ width, height });
        // 10 h du matin : un mode ouvert l'est encore, si le jour a des créneaux.
        const morning = new Date();
        morning.setHours(10, 0, 0, 0);
        await page.clock.setFixedTime(morning);
        await page.goto("/dashboard", { waitUntil: "networkidle" });
        const card = page.getByTestId("dashboard-availability");
        // Réservation fermée à la main : rouge.
        const closed = card.locator(`li[data-mode='${cabinet ? "home" : "cabinet"}']`);
        await expect(closed).toHaveAttribute("data-tone", "red");
        await expect(closed).toContainText("Réservations en ligne désactivées");
        // Ouverte, à 10 h : « Disponible jusqu'à … » (ou « Commence à », « Pause »)
        // avec les horaires, ou « Pas de consultation aujourd'hui » un jour chômé.
        // Plus de « Ouvert / Fermé » (refonte de l'accueil).
        const open = card.locator(`li[data-mode='${cabinet ? "cabinet" : "home"}']`);
        await expect(open).toContainText(/(Disponible jusqu’à|Commence à|Pause, reprise à).*Horaires .* · réservation en ligne ouverte|Pas de consultation aujourd’hui/);
        await expect(open).not.toContainText(/Ouvert|Fermé/);
        // « Gérer » sur téléphone, le même bouton « Gérer les disponibilités ».
        await expect(card.getByRole("button", { name: "Gérer les disponibilités", exact: true })).toBeVisible();
        await page.screenshot(shot(`accueil-${name}-${width}`));
      });
    }
  }
});

test("A09 — nouveau rendez-vous : la première heure libre est choisie, sans alerte", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const early = new Date();
  early.setHours(7, 0, 0, 0);
  await page.clock.setFixedTime(early);
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nouveau rendez-vous" }).first().click();
  const dialog = page.getByRole("dialog", { name: /Nouveau rendez-vous/ });
  const hours = dialog.getByRole("group", { name: "Créneaux libres" });
  const firstFree = hours.getByRole("button").first();
  // Un jour sans heure libre : rien n'est imposé, et aucune alerte.
  if (await firstFree.isVisible().catch(() => false) && /^\d{2}:\d{2}$/.test((await firstFree.textContent()) ?? "")) {
    await expect(firstFree).toHaveAttribute("aria-pressed", "true", { timeout: 10000 });
    await expect(dialog.getByText("Créneau disponible")).toBeVisible();
  }
  await expect(dialog.getByText("Conflit avec un rendez-vous existant")).toHaveCount(0);
  await dialog.screenshot(shot("nouveau-rdv"));
});

test("A08 — téléphone : vue Jour et semaine à pastilles", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  const strip = page.getByTestId("agenda-day-strip");
  await expect(strip).toBeVisible();
  await expect(strip.getByRole("button", { name: /^Afficher / })).toHaveCount(7);
  await expect(strip.getByRole("button", { pressed: true })).toHaveCount(1);
  await page.screenshot(shot("telephone-jour"));
});

test("A05 — tournées en bandeau sous l'en-tête du jour, plus dans la grille", async ({ page }) => {
  for (const [width, height, name] of [[1440, 900, "ordinateur"], [390, 844, "telephone"]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
    const bands = page.getByTestId("agenda-tour-band");
    if ((await bands.count()) === 0) continue; // aucune tournée cette semaine
    await expect(bands.filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator("[data-testid='agenda-event'][aria-label^='Intervention']")).toHaveCount(0);
    await page.screenshot(shot(`tournee-bandeau-${name}`));
  }
});

test("notifications : une carte par demande, le jour, Accepter en premier puis deux actions égales", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^Notifications/ }).first().click();
  const card = page.getByRole("button", { name: "Masquer la notification de Filou" }).locator("xpath=ancestor::li[1]");
  await expect(card).toContainText(/Lun\. 7 déc|lun 7 déc|\d{1,2} déc/i);
  // Chantier 8 : libellés complets, « Accepter la demande » sur toute la largeur.
  const accept = (await card.getByRole("button", { name: "Accepter la demande", exact: true }).boundingBox())!.width;
  const widths = await Promise.all(["Refuser la demande", "Détails"].map(async (name) => (await card.getByRole("button", { name, exact: true }).boundingBox())!.width));
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(2);
  expect(accept).toBeGreaterThan(widths[0] * 1.8);
  await page.waitForTimeout(300);
  await page.screenshot({ path: "test-results/lot2/notifications.png", clip: { x: 980, y: 80, width: 460, height: 820 } });
});
