import { config } from "dotenv";
import { expect, test, type Page } from "./helpers/test";
import { withSectorRight } from "./helpers/sector-right";

config({ path: ".env.local" });

/**
 * Tableau de bord — structure et interactions.
 *
 * Ce qui est vérifié ici n'est pas l'apparence mais ce qu'elle promet : chaque
 * bouton mène quelque part, aucune donnée n'est affichée deux fois, et les
 * cartes d'une même rangée tombent à la même hauteur — le défaut qui donnait
 * à la page son air assemblé bloc par bloc.
 */

async function rowHeights(page: Page) {
  return page.getByTestId("dashboard-grid").evaluate((grid) => {
    const rows = new Map<number, Array<{ id: string; height: number }>>();
    for (const child of grid.children) {
      const box = child.getBoundingClientRect();
      const top = Math.round(box.top);
      const key = [...rows.keys()].find((existing) => Math.abs(existing - top) <= 2) ?? top;
      rows.set(key, [...(rows.get(key) ?? []), { id: child.getAttribute("data-testid") ?? "?", height: Math.round(box.height) }]);
    }
    return [...rows.values()];
  });
}

test("les cartes d’une même rangée ont exactement la même hauteur", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  const problems: string[] = [];
  for (const row of await rowHeights(page)) {
    if (row.length < 2) continue;
    const heights = row.map((item) => item.height);
    if (Math.max(...heights) - Math.min(...heights) > 2) {
      problems.push(row.map((item) => `${item.id}:${item.height}px`).join(" / "));
    }
  }
  expect(problems, `rangées mal alignées :\n${problems.join("\n")}`).toEqual([]);
});

test("aucune donnée n’est affichée deux fois", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });

  // « Cette semaine » était donné à la fois en chiffre clé et dans le résumé
  // d'activité, sous deux libellés différents. Le résumé ne parle plus du
  // nombre de rendez-vous.
  await expect(page.getByTestId("block-stats").getByText("Cette semaine", { exact: true })).toBeVisible();
  await expect(page.getByTestId("block-activitySummary").getByText(/rendez-vous/i)).toHaveCount(0);

  // Le nombre de rappels n'apparaît qu'une fois, dans la carte des rappels.
  await expect(page.getByTestId("block-stats").getByText(/rappels/i)).toHaveCount(0);
});

test("les chiffres clés sont alignés quelle que soit la longueur de leur libellé", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });

  // C'est le défaut d'origine : « Rendez-vous aujourd'hui » tient sur deux
  // lignes, « Cette semaine » sur une, et les chiffres se retrouvaient à des
  // hauteurs différentes.
  const tops = await page.getByTestId("block-stats").evaluate((block) => {
    return [...block.querySelectorAll("[data-testid=kpi-card]")].map((card) => {
      const value = card.querySelector("[data-testid=kpi-value]")!;
      return Math.round(value.getBoundingClientRect().top - card.getBoundingClientRect().top);
    });
  });

  // Quatre chiffres depuis la refonte de décembre 2026 : aujourd'hui, la
  // semaine, le mois, les nouveaux clients.
  expect(tops.length).toBe(4);
  expect(Math.max(...tops) - Math.min(...tops), `décalages des chiffres : ${tops.join(", ")}`).toBeLessThanOrEqual(1);
});

test("le bonjour dit l’état d’ouverture, et « Gérer » ouvre le gestionnaire de disponibilités", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });

  // Les cartes d'ouverture ne sont plus dans la disposition d'origine : leur
  // contenu tient en une phrase sous le bonjour.
  await expect(page.getByTestId("block-availabilityCabinet")).toHaveCount(0);
  const greeting = page.locator("header").filter({ has: page.getByRole("heading", { level: 1, name: /^Bonjour/ }) });
  await expect(greeting).toContainText(/(cabinet|domicile)/i);

  await greeting.getByRole("button", { name: "Gérer les disponibilités" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("les demandes en attente sont à côté du planning, chaque ligne s'ouvre d'un clic", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });

  const planning = (await page.getByTestId("block-planning").boundingBox())!;
  const requests = page.getByTestId("block-requests");
  const box = (await requests.boundingBox())!;
  expect(Math.abs(box.y - planning.y), "même rangée que le planning").toBeLessThanOrEqual(2);
  expect(box.x).toBeGreaterThan(planning.x);

  const first = requests.getByTestId("dashboard-request").first();
  if (await first.count()) {
    // Chantier 4.1 : plus de bouton d'action par ligne ; la ligne ouvre la gestion.
    await expect(requests.getByRole("button", { name: /^Répondre/ })).toHaveCount(0);
    await first.getByRole("button").click();
    await expect(page.getByRole("dialog")).toBeVisible();
  } else {
    await expect(requests.getByText("Aucune demande en attente")).toBeVisible();
  }
});

test("les liens du tableau de bord mènent aux bonnes pages", async ({ page }) => withSectorRight(async () => {
  await page.setViewportSize({ width: 1440, height: 1000 });

  const journeys: Array<[string, RegExp, RegExp]> = [
    ["block-planning", /ouvrir l’agenda/i, /\/dashboard\/agenda$/],
    // Les déplacements se gèrent dans Secteurs depuis le 2026-12-19.
    ["block-nextTour", /planifier une intervention|voir dans secteurs/i, /\/dashboard\/secteurs$/],
    ["block-reminders", /voir toutes les relances/i, /\/dashboard\/rappels$/],
  ];

  for (const [block, linkName, destination] of journeys) {
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await page.getByTestId(block).getByRole("link", { name: linkName }).first().click();
    await expect(page, `« ${linkName.source} » doit mener à ${destination.source}`).toHaveURL(destination);
  }
}));

test("« Nouveau rendez-vous » ouvre le formulaire de création existant", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });

  await page.getByRole("button", { name: "Nouveau rendez-vous" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("le graphique change de pas avec la période choisie", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/dashboard", { waitUntil: "networkidle" });

  const chart = page.getByTestId("block-activityChart");
  // Semaine : sept colonnes, une par jour (phase 6 de la refonte de l'accueil).
  await expect(chart.getByText(/^\d+ cette semaine$/)).toBeVisible();
  await expect(chart.getByTestId("week-column")).toHaveCount(7);
  await chart.getByRole("combobox", { name: "Période du graphique" }).selectOption("year");
  // Même graphique en colonnes sur toutes les périodes (2026-12-17) :
  // douze colonnes, une par mois, le mois en cours encadré.
  await expect(chart.getByText(/^\d+ cette année · par mois$/)).toBeVisible();
  await expect(chart.getByTestId("week-column")).toHaveCount(12);
  await expect(chart.locator('[data-testid="week-column"][data-when="today"]')).toHaveCount(1);
  await chart.getByRole("combobox", { name: "Période du graphique" }).selectOption("month");
  await expect(chart.getByText(/^\d+ ce mois-ci · par semaine$/)).toBeVisible();
  await expect(chart.locator('[data-testid="week-column"][data-when="today"]')).toHaveCount(1);
});
