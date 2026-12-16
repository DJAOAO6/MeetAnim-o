import { expect, test, type Page } from "./helpers/test";
import { config } from "dotenv";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });
const sql = neon(process.env.DATABASE_URL!);

/**
 * Retour visuel et taille des boutons (PLAN-BOUTONS, règle 1.6 ; chantier
 * B1). Trois règles globales et les composants communs, qu'une retouche de
 * `globals.css` défait sans bruit :
 *
 * - la main sur tout ce qui se clique (Tailwind 4 ne la met plus) ;
 * - un bouton blanc qui réagit au survol — la règle qui repeint les fonds
 *   blancs du tableau de bord l'en empêchait ;
 * - un changement à l'appui ;
 * - 44 px au moins, et un nom pour les boutons à icône seule.
 *
 * La demande de test est supprimée à la fin.
 */
const REQUEST_ID = "e2e-buttons-request";
const REQUESTER = "Bertille Bouton";
const FAR = new Date(Date.now() + 50 * 24 * 3600_000).toISOString().slice(0, 10);

/**
 * Les seuls boutons qui n'ont pas la main : ceux qu'on attrape pour déplacer
 * ou étirer quelque chose. Leur curseur dit ce geste-là.
 */
const CURSOR_EXCEPTIONS = [".cursor-grab", ".cursor-grabbing", ".cursor-ns-resize"];

const PAGES = ["/dashboard", "/dashboard/agenda", "/dashboard/clients", "/dashboard/parametres?tab=services"];

async function cleanup() {
  await sql`DELETE FROM "Appointment" WHERE id = ${REQUEST_ID}`;
}

async function useDarkTheme(page: Page) {
  await page.addInitScript(() => localStorage.setItem("1002pattes-dashboard-theme-v2", JSON.stringify({ mode: "dark" })));
}

test.beforeAll(async () => {
  await cleanup();
  // Une demande en attente : ses boutons « Accepter la demande », « Proposer un autre horaire », « Refuser la demande ».
  await sql`INSERT INTO "Appointment" (id, date, start, duration, "clientName", "animalName", "serviceName", mode, location, price, status, notes, "updatedAt")
    VALUES (${REQUEST_ID}, ${`${FAR}T00:00:00.000Z`}, '10:13', 60, ${REQUESTER}, 'Pression', 'Ostéopathie canine', 'CABINET', 'Cabinet', 60, 'PENDING', '', now())`;
});

test.afterAll(cleanup);

test("tout bouton cliquable montre la main", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const path of PAGES) {
    await page.goto(path, { waitUntil: "networkidle" });
    const { checked, wrong } = await page.evaluate((exceptions) => {
      const buttons = [...document.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")].filter((button) => {
        const box = button.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(button).visibility !== "hidden" && !exceptions.some((selector) => button.matches(selector));
      });
      return {
        checked: buttons.length,
        wrong: buttons.filter((button) => getComputedStyle(button).cursor !== "pointer").map((button) => `${getComputedStyle(button).cursor} — ${(button.getAttribute("aria-label") || button.textContent || "").trim().slice(0, 50)}`),
      };
    }, CURSOR_EXCEPTIONS);
    expect(checked, `${path} : des boutons à contrôler`).toBeGreaterThan(0);
    expect(wrong, `${path} : boutons sans la main`).toEqual([]);
  }
});

for (const theme of ["clair", "sombre"] as const) {
  test(`« Proposer un autre horaire » change de fond au survol, et à l'appui (thème ${theme})`, async ({ page }) => {
    if (theme === "sombre") await useDarkTheme(page);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`/dashboard/agenda?date=${FAR}`, { waitUntil: "networkidle" });
    await expect(page.locator("[data-dashboard-theme]").first()).toHaveAttribute("data-theme", theme === "sombre" ? "dark" : "light");

    // Lot 2 : les demandes se traitent dans le panneau « Demandes à traiter ».
    await page.getByRole("button", { name: /demandes? à traiter/ }).first().click();
    const panel = page.getByRole("dialog", { name: "Demandes à traiter" });
    await panel.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
    const button = panel.locator("li").filter({ hasText: REQUESTER }).first().getByRole("button", { name: "Proposer un autre horaire", exact: true });
    await button.scrollIntoViewIfNeeded();
    const background = () => button.evaluate((element) => getComputedStyle(element).backgroundColor);
    await page.mouse.move(5, 5);
    const atRest = await background();

    // Un vrai survol, puis le temps de la transition.
    await button.hover();
    await expect.poll(background, { message: "le fond au survol diffère du fond au repos" }).not.toBe(atRest);

    // À l'appui : relâché hors du bouton, pour ne rien déclencher.
    const box = (await button.boundingBox())!;
    await page.mouse.down();
    await expect.poll(() => button.evaluate((element) => getComputedStyle(element).filter)).toContain("brightness");
    await page.mouse.move(box.x, box.y + 300);
    await page.mouse.up();
    await expect(page.getByRole("dialog", { name: /Rendez-vous de|Proposer un autre horaire/ })).toHaveCount(0);
  });
}

/**
 * Chantier B4 : sur téléphone, tout ce qui se touche fait 44 px au moins
 * dans sa plus petite dimension. Les seules exceptions sont des objets qu'on
 * ne peut pas agrandir sans les dénaturer :
 *
 * - les événements et les créneaux de la grille de l'agenda (leur hauteur
 *   est leur durée) ;
 * - les marqueurs de la carte ;
 * - les poignées de glisser.
 */
// [inert] * : la miniature de l'éditeur de page, qu'on ne vise ni au doigt
// ni au clavier.
const TOUCH_EXCEPTIONS = ["[data-testid='agenda-grid-scroller'] *", ".leaflet-marker-icon", ".leaflet-control *", "[data-drag-handle]", ".cursor-grab", "[inert] *"];

const PHONE_PAGES = [
  "/dashboard",
  "/dashboard/agenda",
  "/dashboard/clients",
  "/dashboard/carte",
  "/dashboard/tournees",
  "/dashboard/rappels",
  "/dashboard/parametres",
  "/dashboard/parametres?tab=services",
  "/dashboard/parametres?tab=availability",
  "/dashboard/parametres?tab=reminders",
  "/dashboard/parametres?tab=tours",
  "/dashboard/parametres?tab=public",
  "/dashboard/parametres?tab=booking-page",
  "/dashboard/parametres?tab=appearance",
  "/dashboard/parametres?tab=navigation",
  "/dashboard/parametres?tab=integrations",
];

test("à 390 px, aucun bouton visible ne fait moins de 44 px", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const [client] = await sql`SELECT c.id FROM "Client" c JOIN "Animal" a ON a."clientId" = c.id WHERE c."archivedAt" IS NULL LIMIT 1`;
  const paths = client ? [...PHONE_PAGES, `/dashboard/clients/${client.id}`] : PHONE_PAGES;

  for (const path of paths) {
    await page.goto(path, { waitUntil: "networkidle" });
    const { checked, small } = await page.evaluate((exceptions) => {
      const controls = [...document.querySelectorAll<HTMLElement>("button, [role='button']")].filter((control) => {
        const box = control.getBoundingClientRect();
        const style = getComputedStyle(control);
        return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && !exceptions.some((selector) => control.matches(selector));
      });
      return {
        checked: controls.length,
        small: controls
          .filter((control) => {
            const box = control.getBoundingClientRect();
            return Math.min(box.width, box.height) < 43.5;
          })
          .map((control) => {
            const box = control.getBoundingClientRect();
            return `${Math.round(box.width)}×${Math.round(box.height)} — ${(control.getAttribute("aria-label") || control.textContent || "").trim().slice(0, 50)}`;
          }),
      };
    }, TOUCH_EXCEPTIONS);
    expect(checked, `${path} : des boutons à contrôler`).toBeGreaterThan(0);
    expect(small, `${path} : boutons de moins de 44 px`).toEqual([]);
  }
});

test("les boutons communs font 44 px ; un bouton à icône a un nom, et son infobulle au clavier", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard/clients", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nouveau client" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nouveau client" });
  // Mesurer après l'animation d'ouverture (léger zoom, globals.css .anim-dialog).
  await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));

  // Button : l'action principale et l'annulation de la fenêtre.
  for (const name of ["Créer le client", "Annuler"]) {
    const box = (await dialog.getByRole("button", { name, exact: true }).boundingBox())!;
    expect(box.height, `« ${name} »`).toBeGreaterThanOrEqual(44);
  }

  // IconButton : la croix. Son intitulé est son nom accessible.
  const close = dialog.getByRole("button", { name: "Fermer", exact: true });
  const box = (await close.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);

  // L'infobulle : absente tant que le bouton n'a ni survol ni focus clavier…
  const tooltip = close.locator("[data-tooltip]");
  await page.mouse.move(5, 5);
  await close.evaluate((element: HTMLElement) => element.blur());
  await expect(tooltip).toBeHidden();
  // … présente dès qu'on y arrive à la tabulation.
  await dialog.getByLabel("Prénom").first().focus();
  await page.keyboard.press("Shift+Tab");
  await expect(close).toBeFocused();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveText("Fermer");

  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
});
