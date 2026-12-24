import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Refonte de l'accueil (maquettes validées par Loïc le 2026-12-08).
 * Captures dans test-results/accueil.
 */
const shot = (name: string) => ({ path: `test-results/accueil/${name}.png` });

test.describe("phase 3 — disponibilités selon l'heure", () => {
  test.describe.configure({ mode: "serial" });
  let original: { cabinetAvailable: boolean; homeAvailable: boolean; practiceMode: string } | undefined;

  test.beforeAll(async () => {
    const [row] = await sql`SELECT "cabinetAvailable", "homeAvailable", "practiceMode" FROM "BusinessProfile" WHERE "organizationId" = 'org-1002-pattes'`;
    original = row as typeof original;
    await sql`UPDATE "BusinessProfile" SET "cabinetAvailable" = true, "homeAvailable" = true, "practiceMode" = 'BOTH' WHERE "organizationId" = 'org-1002-pattes'`;
  });

  test.afterAll(async () => {
    if (!original) return;
    await sql`UPDATE "BusinessProfile" SET "cabinetAvailable" = ${original.cabinetAvailable}, "homeAvailable" = ${original.homeAvailable}, "practiceMode" = ${original.practiceMode} WHERE "organizationId" = 'org-1002-pattes'`;
  });

  for (const [hourOfDay, expected, label] of [
    [6, /Commence à \d{1,2}h\d{2}|Pas de consultation aujourd’hui/, "matin"],
    [10, /Disponible jusqu’à \d{1,2}h\d{2}|Commence à|Pause, reprise à|Pas de consultation aujourd’hui/, "journee"],
    [23, /Journée terminée|Pas de consultation aujourd’hui/, "soir"],
  ] as const) {
    test(`à ${hourOfDay} h : ${label}`, async ({ page }) => {
      const at = new Date();
      at.setHours(hourOfDay, 0, 0, 0);
      await page.clock.setFixedTime(at);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/dashboard", { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Bonjour \S+$/);
      const card = page.getByTestId("dashboard-availability");
      for (const mode of ["cabinet", "home"]) {
        const tile = card.locator(`li[data-mode='${mode}']`);
        await expect(tile).toContainText(expected);
        await expect(tile).not.toContainText(/Ouvert|Fermé/);
      }
      await expect(card.getByRole("button", { name: "Gérer les disponibilités" })).toBeVisible();
      await card.screenshot(shot(`dispos-${label}-1440`));
      if (hourOfDay === 10) {
        await page.setViewportSize({ width: 390, height: 844 });
        const manage = card.getByRole("button", { name: "Gérer les disponibilités" });
        await expect(manage.getByText("Gérer", { exact: true })).toBeVisible();
        await expect(manage.getByText("Gérer les disponibilités", { exact: true })).toBeHidden();
        await card.screenshot(shot("dispos-journee-390"));
      }
    });
  }
});

test.describe("phase 4 — planning du jour", () => {
  test.describe.configure({ mode: "serial" });
  const ids = ["e2e-accueil-p4-passe", "e2e-accueil-p4-prochain", "e2e-accueil-p4-suivant"];
  const now = new Date();
  const TODAY = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  test.beforeAll(async () => {
    await sql`DELETE FROM "Appointment" WHERE id = ANY(${ids})`;
    // Très tôt le matin : avant tout rendez-vous des données de test.
    await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "serviceName", mode, location, price, status, notes, "updatedAt")
      VALUES (${ids[0]}, ${`${TODAY}T00:00:00.000Z`}, '06:00', 30, 'Paul Passé', 'Aube', 'Ostéopathie canine', 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now())`;
    await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "serviceName", mode, location, city, latitude, longitude, price, status, notes, "updatedAt")
      VALUES (${ids[1]}, ${`${TODAY}T00:00:00.000Z`}, '07:00', 30, 'Prune Prochaine', 'Brume', 'Massage canin', 'DOMICILE', '1 rue du Gros-Horloge, 76000 Rouen', 'Rouen', 49.4404, 1.0939, 60, 'CONFIRMED', '', now())`;
    await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "serviceName", mode, location, city, latitude, longitude, price, status, notes, "updatedAt")
      VALUES (${ids[2]}, ${`${TODAY}T00:00:00.000Z`}, '07:45', 30, 'Simon Suivant', 'Cirrus', 'Massage canin', 'DOMICILE', '2 place de la Liberté, 76230 Bois-Guillaume', 'Bois-Guillaume', 49.4625, 1.1205, 60, 'CONFIRMED', '', now())`;
  });

  test.afterAll(async () => {
    await sql`DELETE FROM "Appointment" WHERE id = ANY(${ids})`;
  });

  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    test(`prochain en avant, passé grisé, route estimée (${width}px)`, async ({ page }) => {
      const at = new Date();
      at.setHours(6, 40, 0, 0);
      await page.clock.setFixedTime(at);
      await page.setViewportSize({ width, height });
      await page.goto("/dashboard", { waitUntil: "networkidle" });
      if (width < 768) {
        // L'accueil au doigt (chantier téléphone et tablette, lot 2) : la
        // prochaine visite en grand, puis le planning du jour, comme à l'ordinateur
        // (demande de Loïc, 2026-12-24).
        const overview = page.getByTestId("dashboard-handheld");
        const card = overview.getByRole("region", { name: "Prochain rendez-vous" });
        await expect(card).toContainText("Prochaine visite, dans 20 min");
        await expect(card).toContainText("07:00");
        await expect(card).toContainText("Brume");
        await expect(card).toContainText("Prune Prochaine, à domicile, Rouen");
        await expect(card.getByRole("link", { name: "Itinéraire" })).toBeVisible();
        await expect(overview.getByRole("button", { name: /Voir le rendez-vous de Cirrus/ })).toContainText(/Bois-Guillaume · ≈ \d+ min de route/);
        await expect(overview.getByRole("button", { name: /Voir le rendez-vous d’Aube/ })).toHaveAttribute("data-past", "true");
        await expect(page.getByRole("button", { name: /^Actions rapides/ })).toBeVisible();
        await page.screenshot(shot(`planning-${width}`));
        return;
      }
      const past = page.getByRole("button", { name: /Voir le rendez-vous d’Aube/ });
      await expect(past).toHaveAttribute("data-past", "true");
      const next = page.getByRole("button", { name: /Voir le rendez-vous de Brume/ });
      await expect(next).toHaveAttribute("data-highlighted", "true");
      await expect(next).toContainText("Dans 20 min");
      await expect(next).toContainText("Rouen");
      const following = page.getByRole("button", { name: /Voir le rendez-vous de Cirrus/ });
      await expect(following).toContainText(/Bois-Guillaume · ≈ \d+ min de route/);
      await expect(following).not.toHaveAttribute("data-highlighted", "true");
      await expect(page.getByRole("button", { name: /^Nouveau rendez-vous$/ }).first()).toBeVisible();
      await next.scrollIntoViewIfNeeded();
      await page.screenshot(shot(`planning-${width}`));
    });
  }

  test("« Nouveau rendez-vous » ouvre le formulaire", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Nouveau rendez-vous" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});

test.describe("phase 5 — demandes, relances, tournée", () => {
  test.describe.configure({ mode: "serial" });
  const CLIENT_ID = "e2e-accueil-p5-client";
  const ANIMAL_ID = "e2e-accueil-p5-animal";
  const REQUEST_ID = "e2e-accueil-p5-demande";
  const REMINDER_ID = "e2e-accueil-p5-relance";
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const TOMORROW = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;

  // Les demandes d'exemple plus proches que la nôtre : selon le jour, elles la
  // repoussaient au-delà des deux que l'accueil du téléphone montre.
  let setAside: string[] = [];

  async function cleanup() {
    for (const id of setAside) await sql`UPDATE "Appointment" SET status = 'PENDING' WHERE id = ${id}`;
    setAside = [];
    await sql`DELETE FROM "Appointment" WHERE id = ${REQUEST_ID}`;
    await sql`DELETE FROM "Reminder" WHERE id = ${REMINDER_ID}`;
    await sql`DELETE FROM "Animal" WHERE id = ${ANIMAL_ID}`;
    await sql`DELETE FROM "Client" WHERE id = ${CLIENT_ID}`;
  }

  test.beforeAll(async () => {
    await cleanup();
    const earlier = await sql`UPDATE "Appointment" SET status = 'CANCELLED' WHERE status = 'PENDING' AND date <= ${`${TOMORROW}T00:00:00.000Z`} RETURNING id`;
    setAside = earlier.map((row) => row.id as string);
    await sql`INSERT INTO "Client" (id, "firstName", "lastName", phone, email, city, address, "updatedAt") VALUES (${CLIENT_ID}, 'Odile', 'Quenouille', '06 11 22 33 44', 'odile.quenouille@example.test', 'Rouen', '', now())`;
    await sql`INSERT INTO "Animal" (id, "clientId", name, species, breed, age, weight, sex, avatar, "avatarBackground", history, conditions, treatments, notes, "updatedAt") VALUES (${ANIMAL_ID}, ${CLIENT_ID}, 'Câline', 'Chat', '', '', '', '', '', '', '', '', '', '', now())`;
    await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientId", "animalId", "clientName", "animalName", "serviceName", mode, location, price, status, notes, "createdAt", "updatedAt")
      VALUES (${REQUEST_ID}, ${`${TOMORROW}T00:00:00.000Z`}, '14:00', 45, ${CLIENT_ID}, ${ANIMAL_ID}, 'Odile Quenouille', 'Câline', 'Ostéopathie féline', 'CABINET', 'Cabinet', 55, 'PENDING', '', now() - interval '2 hours', now())`;
    // Très en retard : en tête de la liste, badge rouge.
    await sql`INSERT INTO "Reminder" (id, "clientId", "animalId", "lastConsultation", delay, "dueDate", status, "updatedAt")
      VALUES (${REMINDER_ID}, ${CLIENT_ID}, ${ANIMAL_ID}, now() - interval '30 months', 'TWELVE_MONTHS', now() - interval '900 days', 'DUE', now())`;
  });

  test.afterAll(cleanup);

  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    test(`cartes de l'accueil (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/dashboard", { waitUntil: "networkidle" });

      if (width < 768) {
        // L'accueil au doigt (lot 2) : accepter ou voir depuis la carte.
        const overview = page.getByTestId("dashboard-handheld");
        const row = overview.getByTestId("handheld-request").filter({ hasText: "Câline" });
        await expect(row).toContainText("Câline · chat");
        await expect(row).toContainText(/14:00, cabinet, Odile Quenouille/);
        await expect(row.getByRole("button", { name: "Accepter la demande de Câline" })).toBeVisible();
        await page.screenshot(shot(`demandes-${width}`));
        await row.getByRole("button", { name: "Voir la demande de Câline" }).click();
        const sheet = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
        await expect(sheet.locator("aside")).toContainText("Câline");
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        await expect(sheet).toHaveCount(0);
        // La plus en retard ouvre la liste.
        await expect(overview.locator("section", { hasText: "Relances à envoyer" }).getByRole("listitem").first()).toContainText("Câline");
        await expect(page.getByTestId("tour-departure")).toHaveText(/^Départ \S+ \d{1,2} \S+ · \d{2}:\d{2}$/);
        return;
      }
      const request = page.getByTestId("dashboard-request").filter({ hasText: "Câline" });
      await expect(request).toContainText("Câline (chat) · Odile Quenouille");
      await expect(request).toContainText(/· 14:00 · Cabinet/);
      await expect(request.getByTestId("request-age")).toHaveText(/il y a 2 h|hier/);
      // Chantier 4.1 : la ligne entière s'ouvre d'un clic, sans bouton d'action.
      await expect(request.getByRole("button")).toHaveCount(1);
      await expect(request.getByRole("button")).toContainText("Câline");
      await request.scrollIntoViewIfNeeded();
      await page.screenshot(shot(`demandes-${width}`));

      // Chantier 8, phase 3 : le clic ouvre la fenêtre sur cette demande, fiche ouverte.
      await request.getByRole("button").click();
      const manager = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
      await expect(manager.locator("aside")).toContainText("Câline");
      if (width >= 1100) await expect(manager.locator("[data-row-button][aria-current='true']")).toBeInViewport();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(manager).toHaveCount(0);

      const reminder = page.getByTestId("dashboard-reminder").filter({ hasText: "Câline" });
      await expect(reminder.getByTestId("reminder-delay")).toHaveAttribute("data-tone", "late");
      await expect(reminder.getByTestId("reminder-delay")).toHaveText(/^\d+ j de retard$/);
      await reminder.scrollIntoViewIfNeeded();
      await page.screenshot(shot(`relances-${width}`));

      const departure = page.getByTestId("tour-departure");
      await expect(departure).toHaveText(/^Départ \S+ \d{1,2} \S+ · \d{2}:\d{2}$/);
      await departure.scrollIntoViewIfNeeded();
      await page.screenshot(shot(`tournee-${width}`));
    });
  }

  test("une demande s'ouvre d'un clic dans la gestion des rendez-vous, sans rien accepter", async ({ page }) => {
    // Chantier 4.1 (2026-12-16) : plus de « Accepter » ni de « Répondre » par
    // ligne ; on répond depuis la gestion des rendez-vous.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    const card = page.getByTestId("block-requests");
    await expect(card.getByRole("button", { name: /^Accepter/ })).toHaveCount(0);
    await expect(card.getByRole("button", { name: /^Répondre/ })).toHaveCount(0);

    await page.getByTestId("dashboard-request").filter({ hasText: "Câline" }).getByRole("button").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Câline");
    await page.screenshot(shot("demandes-ouverture-1440"));
    // Chantier 8 : Échap ferme d'abord la fiche, puis la fenêtre.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    const [row] = await sql`SELECT status FROM "Appointment" WHERE id = ${REQUEST_ID}`;
    expect(row.status).toBe("PENDING");
  });

  test("« Envoyer » relance un client, « Tout relancer » demande confirmation", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });

    const sendAll = page.getByRole("button", { name: "Tout relancer" });
    if (await sendAll.isVisible()) {
      await sendAll.click();
      const confirm = page.getByRole("dialog");
      await expect(confirm).toContainText(/Relancer \d+ clients? \?/);
      await page.screenshot(shot("relances-tout-1440"));
      await confirm.getByRole("button", { name: "Annuler" }).click();
      await expect(confirm).toBeHidden();
    }

    await page.getByRole("button", { name: "Envoyer la relance — Câline, Odile Quenouille" }).click();
    await expect(page.getByText("1 relance envoyée.")).toBeVisible();
    await expect.poll(async () => (await sql`SELECT status FROM "Reminder" WHERE id = ${REMINDER_ID}`)[0].status).toBe("SENT");
  });
});

test.describe("phase 6 — chiffres clés et rendez-vous de la semaine", () => {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    test(`courbes, comparaisons et sept colonnes (${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/dashboard", { waitUntil: "networkidle" });

      const stats = page.getByTestId("block-stats");
      const cards = stats.getByTestId("kpi-card");
      const count = await cards.count();
      expect(count).toBeGreaterThanOrEqual(4);
      // Chaque chiffre se compare à la même date le mois dernier.
      await expect(stats.getByTestId("kpi-comparison")).toHaveCount(count);
      await expect(cards.nth(0).getByTestId("kpi-comparison")).toHaveText(/^(\+\d+|−\d+|=) vs \d{1,2} \S+$/);
      // La flèche est une icône (l'iPad dessinait « ↗ » en émoji) : présente dès qu'il y a un écart.
      for (const item of await stats.getByTestId("kpi-comparison").all()) await expect(item.locator("svg")).toHaveCount(await item.getAttribute("data-trend") === "equal" ? 0 : 1);
      await expect(cards.nth(1).getByTestId("kpi-comparison")).toContainText(/vs sem\. du \d{1,2} /);
      await expect(cards.nth(2).getByTestId("kpi-comparison")).toContainText(/vs 1(–\d{1,2})? /);
      for (const trend of await stats.getByTestId("kpi-comparison").evaluateAll((items) => items.map((item) => item.getAttribute("data-trend")))) {
        expect(["up", "down", "equal"]).toContain(trend);
      }
      if (width === 1440) await expect(stats.getByTestId("kpi-sparkline")).toHaveCount(count);
      await stats.scrollIntoViewIfNeeded();
      await page.screenshot(shot(`chiffres-${width}`));

      const chart = page.getByTestId("block-activityChart");
      const columns = chart.getByTestId("week-column");
      await expect(columns).toHaveCount(7);
      await expect(chart.locator("[data-when='today']")).toHaveCount(1);
      const days = await columns.evaluateAll((items) => items.map((item) => ({
        closed: item.hasAttribute("data-closed"),
        count: Number(item.querySelector("[data-testid=week-count]")?.textContent ?? "0"),
        bar: item.querySelector<HTMLElement>("[data-testid=week-bar]")?.getBoundingClientRect().height ?? 0,
        closedText: item.textContent?.includes("Fermé") ?? false,
      })));
      const max = Math.max(...days.map((day) => day.count));
      const tallest = Math.max(...days.map((day) => day.bar));
      for (const day of days) {
        if (day.closed) { expect(day.closedText).toBe(true); continue; }
        // Pas de barre pour zéro ; hauteur proportionnelle au jour le plus chargé.
        if (day.count === 0) expect(day.bar).toBe(0);
        else expect(Math.abs(day.bar - (tallest * day.count) / max)).toBeLessThanOrEqual(1.5);
      }
      await chart.scrollIntoViewIfNeeded();
      await page.screenshot(shot(`rendez-vous-semaine-${width}`));
    });
  }
});
