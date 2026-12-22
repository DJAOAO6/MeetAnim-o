import { config } from "dotenv";
import { expect, test, type Page } from "./helpers/test";
import { neon } from "./helpers/sql";
import { openAppointmentsManager } from "./helpers/floating-actions";

config({ path: ".env.local" });

/**
 * Rendez-vous — création et gestion.
 *
 * Le parcours visé est celui d'un appel téléphonique : trouver le client,
 * le créer s'il est inconnu, ajouter son animal, poser le créneau, valider.
 * Les tests suivent ce parcours plutôt que les composants un par un, parce
 * que c'est là que les régressions font mal.
 *
 * Ils nettoient derrière eux : ces scénarios écrivent de vrais clients, de
 * vrais animaux et de vrais rendez-vous en base.
 */
const CREATED_CLIENT = "E2E-Modal Tournesol";

async function cleanup() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE 'E2E-Modal%'`;
  await sql`DELETE FROM "Animal" WHERE "clientId" IN (SELECT id FROM "Client" WHERE "lastName" = 'Tournesol')`;
  await sql`DELETE FROM "Client" WHERE "lastName" = 'Tournesol'`;
}

async function openCreate(page: Page) {
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Nouveau rendez-vous", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Nouveau rendez-vous" })).toBeVisible();
}

/** Premier jour, à partir de J+3, où aucun rendez-vous actif n'est posé. */
async function freeDayId(sql: ReturnType<typeof neon>): Promise<string> {
  for (let offset = 3; offset < 120; offset++) {
    const dateId = new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const [row] = await sql`SELECT count(*)::int AS n FROM "Appointment" WHERE date::date = ${dateId}::date AND status <> 'CANCELLED'`;
    if (row.n === 0) return dateId;
  }
  throw new Error("Aucun jour libre dans les 120 prochains jours");
}

test.beforeAll(cleanup);
test.afterAll(cleanup);

test("la fenêtre est centrée, pas un tiroir latéral, et se ferme par Échap", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await openCreate(page);
  // Une fois l'animation d'ouverture finie : le formulaire garde ses 720 px à côté de la fiche (2026-12-21).
  await expect(page.getByRole("region", { name: "Fiche du rendez-vous" })).toBeVisible();
  await expect.poll(async () => Math.round((await page.getByRole("dialog").first().boundingBox())!.width)).toBe(1050);

  // Le reproche d'origine : un panneau collé au bord droit. Une fenêtre
  // centrée a des marges comparables des deux côtés.
  const box = (await page.getByRole("dialog").first().boundingBox())!;
  const leftGap = box.x;
  const rightGap = 1440 - (box.x + box.width);
  expect(Math.abs(leftGap - rightGap), "la fenêtre doit être centrée").toBeLessThanOrEqual(4);
  expect(box.height).toBeLessThanOrEqual(950 * 0.92);

  // Sans la place pour la fiche, règle des fenêtres (décembre 2026) : un formulaire tient sur une colonne de 720 px.
  await page.setViewportSize({ width: 1080, height: 950 });
  await expect(page.getByRole("region", { name: "Fiche du rendez-vous" })).toBeHidden();
  const narrow = (await page.getByRole("dialog").first().boundingBox())!;
  expect(narrow.width, "largeur d’un formulaire").toBeGreaterThan(700);
  expect(narrow.width).toBeLessThanOrEqual(720);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Nouveau rendez-vous" })).toHaveCount(0);
});

test("la fiche de droite se remplit pendant la saisie, avec une durée tapée librement", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await openCreate(page);
  const card = page.getByRole("region", { name: "Fiche du rendez-vous" });
  await expect(card.getByText("Client à choisir")).toBeVisible();
  await expect(card.getByRole("status")).toContainText("Encore");

  await page.getByRole("combobox", { name: /rechercher un client par nom/i }).fill("Dupont");
  await page.getByRole("listbox", { name: "Clients trouvés" }).getByRole("option").first().click();
  await expect(card.getByText("Client à choisir")).toHaveCount(0);
  await expect(card.getByText(/Dupont/)).toBeVisible();

  // Pas de liste imposée : 37 minutes, et la fiche suit.
  const duration = page.getByLabel("Durée");
  await duration.fill("37");
  await expect(card.getByText(/37 min/)).toBeVisible();
  // Une durée impossible ne change rien, et la dernière valable revient.
  await duration.fill("0");
  await duration.blur();
  await expect(duration).toHaveValue("37");
  await expect(card.getByRole("status")).toHaveText("Tout est prêt");
});

test("chercher un client remplit l’aperçu avec ses vraies données", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await openCreate(page);

  const preview = page.getByRole("complementary", { name: "Aperçu du rendez-vous" });
  await expect(preview.getByText("Aucun client choisi")).toBeVisible();

  await page.getByRole("combobox", { name: /rechercher un client par nom/i }).fill("Dupont");
  const results = page.getByRole("listbox", { name: "Clients trouvés" });
  // Marie Dupont, cliente fixe du jeu d'essai : le reste est tiré au hasard,
  // et un autre Dupont, sans chien, peut sortir en premier.
  await results.getByRole("option").filter({ hasText: "Marie Dupont" }).first().click();

  // L'aperçu se met à jour immédiatement, sans validation intermédiaire.
  await expect(preview.getByText("Aucun client choisi")).toHaveCount(0);
  await expect(preview.getByText(/Dupont/)).toBeVisible();
  // L'animal du client est proposé avec son espèce, sa race et son âge — à cocher (visite, chantier C6).
  const animals = page.getByRole("group", { name: "Animaux du rendez-vous" });
  await expect(animals.getByText(/Chien/).first()).toBeVisible();
  await expect(animals.getByRole("checkbox").first()).toBeChecked();
});

test("la durée et le tarif viennent des prestations réglées, jamais d\u2019une valeur codée en dur", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  const services = await sql`SELECT name, duration, "cabinetPrice" FROM "Service" WHERE active = true ORDER BY name ASC LIMIT 3`;
  test.skip(services.length === 0, "aucune prestation active enregistrée sur cet environnement");

  await page.setViewportSize({ width: 1440, height: 950 });
  await openCreate(page);

  // Chaque prestation est vérifiée contre ce que la base dit d'elle : c'est
  // la seule façon de prouver qu'aucune durée ni aucun tarif n'est écrit dans
  // le formulaire (l'ancien partait de « Ostéopathie canine », 60 min, 60 €).
  for (const service of services) {
    await page.getByLabel("Prestation").selectOption({ label: service.name as string });
    await expect(page.getByLabel("Durée")).toHaveValue(String(service.duration));
    await expect(page.getByLabel("Prix")).toHaveValue(String(service.cabinetPrice));
  }

  // Le tarif suit aussi le lieu : une visite à domicile n'est pas facturée
  // comme une venue au cabinet.
  const home = await sql`SELECT name, "homePrice", "cabinetPrice" FROM "Service" WHERE active = true AND "homePrice" <> "cabinetPrice" LIMIT 1`;
  if (home.length > 0) {
    await page.getByLabel("Prestation").selectOption({ label: home[0].name as string });
    await page.getByRole("group", { name: "Lieu du rendez-vous" }).getByRole("button", { name: "Domicile" }).click();
    await expect(page.getByLabel("Prix")).toHaveValue(String(home[0].homePrice));
  }
});

test("le créneau est vérifié en direct et le conflit est annoncé avant d’enregistrer", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`DELETE FROM "Appointment" WHERE "clientName" LIKE 'E2E-Modal%'`;
  // Un jour sans aucun rendez-vous : le seul conflit possible doit être
  // celui que le test pose, sinon « Créneau disponible » dépend des données.
  const dateId = await freeDayId(sql);
  await sql`INSERT INTO "Appointment" ("id", "date", "start", "duration", "clientName", "animalName", "serviceName", "mode", "location", "price", "status", "notes", "createdAt", "updatedAt")
    VALUES (${`e2e-modal-${Date.now()}`}, ${`${dateId}T00:00:00.000Z`}, '10:00', 60, 'E2E-Modal Occupe', 'Bloc', 'Séance', 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now())`;

  await page.setViewportSize({ width: 1440, height: 950 });
  await openCreate(page);

  await page.getByLabel("Date").fill(dateId);
  await page.getByLabel("Heure").fill("10:30");
  // Le créneau chevauche celui de 10:00–11:00 : le conflit doit être annoncé
  // sans avoir à tenter l'enregistrement.
  await expect(page.getByText("Conflit avec un rendez-vous existant")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Déjà occupé de 10:00/)).toBeVisible();

  await page.getByLabel("Heure").fill("15:00");
  await expect(page.getByText("Créneau disponible")).toBeVisible({ timeout: 15000 });
});

test("créer un client puis son animal sans quitter le rendez-vous, et enregistrer", async ({ page }) => {
  const dateId = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  await page.setViewportSize({ width: 1440, height: 950 });
  await openCreate(page);

  // Créneau et prestation saisis AVANT la création du client : c'est ce qui
  // vérifie que les sous-fenêtres ne font pas perdre la saisie en cours.
  await page.getByLabel("Date").fill(dateId);
  await page.getByLabel("Heure").fill("16:30");

  await page.getByRole("combobox", { name: /rechercher un client par nom/i }).fill("Tournesol");
  await page.getByRole("button", { name: /Créer « Tournesol »/ }).click();

  await expect(page.getByRole("heading", { name: "Nouveau client", exact: true })).toBeVisible();
  const clientForm = page.locator("form#quick-create-client");
  await clientForm.getByLabel("Prénom *").fill("E2E-Modal");
  await clientForm.getByLabel("Nom *", { exact: true }).fill("Tournesol");
  await clientForm.getByLabel("Téléphone").fill("06 99 99 99 99");
  await page.getByRole("button", { name: "Créer le client et continuer" }).click();

  // Enchaînement : un client neuf n'a pas d'animal, la fenêtre suivante
  // s'ouvre d'elle-même.
  await expect(page.getByRole("heading", { name: "Nouvel animal", exact: true })).toBeVisible({ timeout: 15000 });
  const animalForm = page.locator("form#quick-create-animal");
  // Les mêmes champs que la fiche animal, sans le texte « se complètent depuis la fiche ».
  // Le facultatif est replié derrière « Plus d’options ».
  await animalForm.getByRole("button", { name: /Plus d’options/ }).click();
  await expect(animalForm.getByLabel("Antécédents")).toBeVisible();
  await expect(animalForm.getByText(/se complètent depuis la fiche/)).toHaveCount(0);
  await animalForm.getByLabel("Nom *", { exact: true }).fill("Milou");
  await animalForm.getByRole("radio", { name: "Chien" }).check();
  // Race suggérée selon l'espèce.
  await animalForm.getByLabel("Race").fill("fox terrier à poil d");
  await page.getByRole("option", { name: "Fox Terrier à poil dur" }).click();
  await animalForm.getByLabel("Date de naissance").fill("2022-04-15");
  await expect(animalForm.getByLabel("Âge")).toBeDisabled();
  // Sans sexe : refusé, le message sous le champ, le focus dessus.
  await page.getByRole("button", { name: "Ajouter l’animal et continuer" }).click();
  await expect(animalForm.getByText("Indiquez le sexe de l’animal.")).toBeVisible();
  await expect(animalForm.getByRole("radio", { name: "Mâle" })).toBeFocused();
  await animalForm.getByText("Mâle", { exact: true }).click();
  await expect(animalForm.getByRole("radio", { name: "Mâle" })).toBeChecked();
  await page.getByRole("button", { name: "Ajouter l’animal et continuer" }).click();
  await expect(page.getByRole("heading", { name: "Nouvel animal", exact: true })).toHaveCount(0, { timeout: 15000 });

  // Rien n'a été perdu : la date et l'heure saisies avant sont toujours là.
  await expect(page.getByLabel("Date")).toHaveValue(dateId);
  await expect(page.getByLabel("Heure")).toHaveValue("16:30");

  const preview = page.getByRole("complementary", { name: "Aperçu du rendez-vous" });
  await expect(preview.getByText(CREATED_CLIENT)).toBeVisible();
  await expect(preview.getByText("Milou")).toBeVisible();

  await page.getByRole("button", { name: "Créer le rendez-vous" }).click();
  await expect(page.getByText("Rendez-vous créé")).toBeVisible({ timeout: 20000 });

  const sql = neon(process.env.DATABASE_URL!);
  const rows = await sql`SELECT "clientName", "animalName", "start" FROM "Appointment" WHERE "clientName" = ${CREATED_CLIENT}`;
  expect(rows.length, "le rendez-vous doit exister en base").toBe(1);
  expect(rows[0].animalName).toBe("Milou");
  expect(rows[0].start).toBe("16:30");

  // La fiche de l'animal contient la race suggérée, la date de naissance et le sexe.
  const [animal] = await sql`SELECT a.breed, a.sex, to_char(a."birthDate", 'YYYY-MM-DD') AS "birthDate", c.id AS "clientId" FROM "Animal" a JOIN "Client" c ON c.id = a."clientId" WHERE c."lastName" = 'Tournesol'`;
  expect(animal).toMatchObject({ breed: "Fox Terrier à poil dur", sex: "Mâle", birthDate: "2022-04-15" });
  await page.goto(`/dashboard/clients/${animal.clientId}`, { waitUntil: "networkidle" });
  await expect(page.getByText("Fox Terrier à poil dur").first()).toBeVisible();
  // Espaces insécables : l'âge ne se coupe pas en fin de ligne.
  await expect(page.getByRole("region", { name: "Milou", exact: true }).getByText(/^\d+\sans(\set\s\d+\smois)?$/).first()).toBeVisible();
});

test("le centre de gestion filtre, sélectionne et propose les actions du statut", async ({ page }) => {
  // Un rendez-vous aujourd'hui (« à venir » toute la journée) : la liste a
  // toujours quelque chose à montrer, quel que soit le jour.
  const sql = neon(process.env.DATABASE_URL!);
  const today = new Date().toISOString().slice(0, 10);
  await sql`INSERT INTO "Appointment" ("id", "date", "start", "duration", "clientName", "animalName", "serviceName", "mode", "location", "price", "status", "notes", "createdAt", "updatedAt")
    VALUES (${`e2e-modal-week-${Date.now()}`}, ${`${today}T00:00:00.000Z`}, '06:30', 30, 'E2E-Modal Semaine', 'Hebdo', 'Séance', 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now())`;

  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await openAppointmentsManager(page);
  await expect(page.getByRole("heading", { name: "Gestion des rendez-vous" })).toBeVisible();

  // Chantier 8, phase 2 : plus de filtre de date ni de « Réinitialiser » ;
  // À venir montre tout ce qui vient, la fiche n'existe qu'après un clic.
  const dialog = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
  const rows = dialog.locator("li");
  await expect(rows.first()).toBeVisible({ timeout: 15000 });
  await expect(dialog.locator("aside"), "pas de fiche sans sélection").toHaveCount(0);

  // Un rendez-vous confirmé : une demande en attente n'a pas de bouton « Modifier ».
  await rows.filter({ hasText: "Confirmé" }).first().locator("[data-row-button]").click();
  await expect(dialog.locator("aside")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Modifier", exact: true })).toBeVisible();

  // Recherche sans résultat : message dédié ; l'effacer rend la liste.
  const search = dialog.getByRole("searchbox", { name: /rechercher un client/i });
  await search.fill("zzzzz-introuvable");
  await expect(dialog.getByText("Aucun rendez-vous ne correspond à cette recherche.")).toBeVisible();
  await search.fill("");
  await expect(rows.first()).toBeVisible();
});

test("la fiche n’offre que ce que le statut autorise", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await openAppointmentsManager(page);

  // Chantier 8, phase 2 : les gestes sont dans la fiche (pied et menu « ⋯ »).
  const dialog = page.getByRole("dialog", { name: "Gestion des rendez-vous" });
  const row = dialog.locator("li").filter({ hasText: "Confirmé" }).first();
  await expect(row).toBeVisible({ timeout: 15000 });
  await row.locator("[data-row-button]").click();
  const sheet = dialog.locator("aside");
  await expect(sheet.getByRole("button", { name: "Modifier", exact: true })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Déplacer", exact: true })).toBeVisible();
  // Déjà confirmé : proposer « Accepter la demande » serait un clic sans effet.
  await expect(sheet.getByRole("button", { name: "Accepter la demande" })).toHaveCount(0);
  await expect(sheet.getByRole("button", { name: "Marquer comme terminé" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Annuler le rendez-vous" })).toBeVisible();

  await sheet.getByRole("button", { name: /^Plus d’actions/ }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Dupliquer" })).toBeVisible();

  // Échap referme le menu sans refermer la fenêtre qui le contient.
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Gestion des rendez-vous" })).toBeVisible();
});

test("annuler un rendez-vous passe par une confirmation et libère le créneau", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  const dateId = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const id = `e2e-modal-cancel-${Date.now()}`;
  await sql`INSERT INTO "Appointment" ("id", "date", "start", "duration", "clientName", "animalName", "serviceName", "mode", "location", "price", "status", "notes", "createdAt", "updatedAt")
    VALUES (${id}, ${`${dateId}T00:00:00.000Z`}, '11:00', 60, 'E2E-Modal Annule', 'Filou', 'Séance', 'CABINET', 'Cabinet', 60, 'CONFIRMED', '', now(), now())`;

  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto("/dashboard/agenda", { waitUntil: "networkidle" });
  await openAppointmentsManager(page);
  await page.getByRole("dialog").getByRole("searchbox", { name: /rechercher un client/i }).fill("E2E-Modal Annule");

  const row = page.getByRole("dialog").locator("li").first();
  await expect(row).toBeVisible({ timeout: 15000 });
  // Chantier 8, phase 2 : « Annuler le rendez-vous » est au pied de la fiche.
  await row.locator("[data-row-button]").click();
  await page.getByRole("dialog").locator("aside").getByRole("button", { name: "Annuler le rendez-vous" }).click();

  // Action destructive : jamais sans confirmation.
  await expect(page.getByText("Annuler ce rendez-vous ?")).toBeVisible();
  await page.getByRole("dialog", { name: "Annuler ce rendez-vous ?" }).getByRole("button", { name: "Annuler le rendez-vous" }).click();
  await expect(page.getByText(/le créneau est de nouveau libre/i)).toBeVisible({ timeout: 20000 });

  const rows = await sql`SELECT status FROM "Appointment" WHERE id = ${id}`;
  expect(rows[0].status, "annulé, pas supprimé : l’historique est conservé").toBe("CANCELLED");
  await sql`DELETE FROM "Appointment" WHERE id = ${id}`;
});

test("après création, « Voir dans l’agenda » ouvre la semaine du rendez-vous", async ({ page }) => {
  // Un jour libre à environ trois semaines : hors de la semaine affichée.
  const sql = neon(process.env.DATABASE_URL!);
  let dateId = "";
  for (let offset = 21; offset < 60 && !dateId; offset++) {
    const candidate = new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const day = new Date(`${candidate}T12:00:00Z`).getUTCDay();
    if (day === 0 || day === 6) continue;
    const [row] = await sql`SELECT count(*)::int AS n FROM "Appointment" WHERE date::date = ${candidate}::date AND status <> 'CANCELLED'`;
    if (row.n === 0) dateId = candidate;
  }

  await page.setViewportSize({ width: 1440, height: 950 });
  await openCreate(page);
  await page.getByLabel("Date").fill(dateId);
  await page.getByLabel("Heure").fill("11:00");
  await page.getByRole("combobox", { name: /rechercher un client par nom/i }).fill("E2E-Modal Agenda");
  await page.getByRole("button", { name: "Utiliser ce nom sans créer de fiche" }).click();
  const animalName = page.getByLabel(/Nom de l’animal|Animal/).first();
  if (await animalName.isVisible().catch(() => false)) await animalName.fill("ToastE2E");

  await page.getByRole("button", { name: "Créer le rendez-vous" }).click();
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "Rendez-vous créé" });
  await expect(toast).toBeVisible({ timeout: 20000 });
  await toast.getByRole("button", { name: "Voir dans l’agenda" }).click();

  await page.waitForURL(`**/dashboard/agenda?date=${dateId}`);
  // La semaine affichée est celle du rendez-vous : sa carte y est.
  await expect(page.locator("[data-testid='agenda-event'][aria-label*='E2E-Modal Agenda']")).toBeVisible({ timeout: 15000 });
});
