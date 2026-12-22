import type { Browser, BrowserContext, Page } from "@playwright/test";
import { expect, test } from "../helpers/test";
import { neon } from "../helpers/sql";

/**
 * « Ma journée » sans réseau (étude du 2026-12-22) : option par appareil,
 * aujourd'hui et demain, sans notes ni prix, effacée à la déconnexion et au
 * changement de compte.
 */
const sql = neon(process.env.DATABASE_URL!);
const stamp = Date.now();
const PASSWORD = "Journee-Test-2026!";
const accounts = [1, 2].map((index) => ({ id: `ma-journee-${index}-${stamp}`, email: `ma-journee-${index}-${stamp}@test.example` }));
const paris = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + days * 86_400_000));
const SECRET = "Code du portail 4821";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const bcrypt = (await import("bcryptjs")).default;
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (const account of accounts) {
    await sql`
      INSERT INTO "User" (id, email, "passwordHash", "firstName", "lastName", role, permissions, "organizationId", "passwordChangedAt", "updatedAt")
      VALUES (${account.id}, ${account.email}, ${hash}, 'Ma', 'Journée', 'PRACTITIONER', ARRAY[]::text[], 'org-1002-pattes', now() - interval '60 days', now())`;
  }
  const rows = [["home", paris(0), "06:07", "DOMICILE", "3 rue des Lilas, 76000 Rouen"], ["cabinet", paris(1), "06:09", "CABINET", "Cabinet"]];
  for (const [key, date, start, mode, location] of rows) {
    await sql`
      INSERT INTO "Appointment" (id, "clientName", "animalName", "animalSpecies", "serviceName", date, start, duration, mode, location, price, status, notes, "organizationId", "updatedAt")
      VALUES (${`mj-${key}-${stamp}`}, ${`Horsligne ${key}`}, 'Oslo', 'Chien', 'Ostéopathie canine', ${date}::timestamp, ${start}, 45, ${mode}::"VisitMode", ${location}, 77, 'CONFIRMED', ${SECRET}, 'org-1002-pattes', now())`;
  }
});

test.afterAll(async () => {
  await sql`DELETE FROM "Appointment" WHERE id LIKE ${`mj-%-${stamp}`}`;
  for (const { id } of accounts) {
    await sql`DELETE FROM "Session" WHERE "userId" = ${id}`;
    await sql`DELETE FROM "AuditLog" WHERE "userId" = ${id} OR "entityId" = ${id}`;
    await sql`DELETE FROM "User" WHERE id = ${id}`;
  }
});

const phone = (browser: Browser) => browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard**");
}

/** Ce que l'appareil garde vraiment, lu dans la base du navigateur. */
const stored = (page: Page) => page.evaluate(() => new Promise<{ owner: string; visits: { clientName: string }[] } | null>((resolve, reject) => {
  const opening = indexedDB.open("1002pattes-ma-journee", 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore("copie");
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const request = opening.result.transaction("copie").objectStore("copie").get("journee");
    request.onsuccess = () => { opening.result.close(); resolve(request.result ?? null); };
  };
}));
const workers = (page: Page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
const option = (page: Page) => page.getByRole("switch", { name: "Garder ma journée sur cet appareil" });

async function turnOn(page: Page) {
  await page.goto("/dashboard/parametres/compte", { waitUntil: "networkidle" });
  await expect(option(page)).not.toBeChecked();
  await option(page).tap();
  await expect(page.getByText(/^Dernière copie à \d+ h \d{2}/)).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.getRegistration("/dashboard").then(async (registration) => {
    while (!registration?.active) await new Promise((resolve) => setTimeout(resolve, 50));
  }));
}

async function openOffline(context: BrowserContext, page: Page, path: string) {
  await context.setOffline(true);
  await page.goto(path, { waitUntil: "load" });
}

test("coupée d'office, puis la journée s'ouvre sans réseau, sans notes ni prix", async ({ browser }) => {
  const context = await phone(browser);
  const page = await context.newPage();
  await login(page, accounts[0].email);
  expect(await stored(page), "rien sans l'option").toBeNull();
  expect(await workers(page)).toBe(0);
  await turnOn(page);

  const copy = JSON.stringify(await stored(page));
  expect(copy).toContain("Horsligne home");
  expect(copy).not.toContain(SECRET);
  expect(copy).not.toMatch(/"(price|notes|id|clientId|animalId|clientPhone)"/);

  await openOffline(context, page, "/dashboard/agenda");
  await expect(page.getByRole("heading", { level: 1, name: "Ma journée" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText(/Réseau absent ou trop faible.*Copie de \d+ h \d{2}/);
  const today = page.getByRole("listitem").filter({ hasText: "Horsligne home" });
  await expect(today).toContainText("3 rue des Lilas, 76000 Rouen");
  await expect(today.getByRole("link", { name: "Itinéraire" })).toHaveAttribute("href", /destination=3%20rue%20des%20Lilas/);
  await expect(page.getByRole("listitem").filter({ hasText: "Horsligne cabinet" })).toContainText("Au cabinet");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([/^Aujourd’hui, /, /^Demain, /]);
  await expect(page.locator("body")).not.toContainText(SECRET);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Le réseau revient : le logiciel se rouvre, à la page demandée.
  await context.setOffline(false);
  await page.getByRole("button", { name: /Réessayer|Ouvrir le logiciel/ }).tap();
  await expect(page.getByRole("navigation", { name: "Navigation principale (mobile)" })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard\/agenda/);
  await context.close();
});

test("déconnexion : la copie s'efface ; un autre compte ne la voit jamais et n'hérite pas de l'option", async ({ browser }) => {
  const context = await phone(browser);
  const page = await context.newPage();
  await login(page, accounts[0].email);
  await turnOn(page);

  // Session fermée ailleurs : la page de connexion suffit à effacer.
  await sql`UPDATE "Session" SET "revokedAt" = now() WHERE "userId" = ${accounts[0].id}`;
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  await expect.poll(() => stored(page)).toBeNull();
  await openOffline(context, page, "/dashboard");
  await expect(page.getByRole("status")).toContainText("Aucune copie");
  await context.setOffline(false);

  // Le même compte revient : son option l'attendait.
  await login(page, accounts[0].email);
  await expect.poll(async () => (await stored(page))?.owner).toBe(accounts[0].id);
  // Se déconnecter depuis « Plus ».
  await page.getByRole("navigation", { name: "Navigation principale (mobile)" }).getByRole("button", { name: "Plus" }).tap();
  await page.getByRole("button", { name: "Se déconnecter" }).tap();
  await page.getByRole("dialog").getByRole("button", { name: "Se déconnecter" }).last().tap();
  await expect(page).toHaveURL(/\/login/);
  await expect.poll(() => stored(page)).toBeNull();

  // Un autre compte sur le même appareil.
  await login(page, accounts[1].email);
  await expect.poll(() => workers(page)).toBe(0);
  await page.goto("/dashboard/parametres/compte", { waitUntil: "networkidle" });
  await expect(option(page)).not.toBeChecked();
  expect(await stored(page)).toBeNull();
  await context.close();
});

test("option coupée : plus de copie ni de service worker ; jours passés : effacés à l'ouverture", async ({ browser }) => {
  const context = await phone(browser);
  const page = await context.newPage();
  await login(page, accounts[1].email);
  await turnOn(page);
  await option(page).tap();
  await expect(option(page)).not.toBeChecked();
  await expect.poll(() => workers(page)).toBe(0);
  expect(await stored(page)).toBeNull();

  await turnOn(page);
  await page.clock.setFixedTime(new Date(Date.now() + 3 * 86_400_000));
  await openOffline(context, page, "/dashboard");
  await expect(page.getByRole("status")).toContainText("trop ancienne");
  await expect(page.getByText("Horsligne")).toHaveCount(0);
  expect(await stored(page)).toBeNull();
  await context.close();
});
