import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

const EMAIL = "praticien-test@pf-osteo-animale.fr";

type Availability = { closures: Array<{ id: string; date: string; endDate?: string; scope: string; reason: string }>; publicMessage?: string };

async function profile(): Promise<{ slug: string; cabinetAvailable: boolean; homeAvailable: boolean; availability: Availability }> {
  const sql = neon(process.env.DATABASE_URL!);
  const [row] = await sql`SELECT slug, "cabinetAvailable", "homeAvailable", availability FROM "BusinessProfile" LIMIT 1`;
  return row as { slug: string; cabinetAvailable: boolean; homeAvailable: boolean; availability: Availability };
}

async function restore(original: { cabinetAvailable: boolean; homeAvailable: boolean; availability: Availability }) {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "BusinessProfile" SET "cabinetAvailable" = ${original.cabinetAvailable}, "homeAvailable" = ${original.homeAvailable}, availability = ${JSON.stringify(original.availability)}::jsonb`;
}

function inDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * Gestionnaire de disponibilités. Ce qui compte n'est pas l'affichage du
 * badge mais l'effet réel : ce que la base enregistre, et ce que voit un
 * visiteur sur la page de réservation. Les vérifications portent donc sur ces
 * deux points, jamais seulement sur le DOM du tableau de bord.
 *
 * Un seul parcours pour tout le scénario : la connexion est limitée en débit
 * côté serveur, et l'état du cabinet est une donnée partagée qu'il faut
 * remettre en place à la fin.
 */
test("fermer, programmer une fermeture, afficher un message, puis rouvrir", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "User" SET permissions = ARRAY['MANAGE_PUBLIC_SETTINGS'] WHERE email = ${EMAIL}`;
  const original = await profile();

  try {
    await page.goto("/dashboard");

    // CAS 1 — fermeture immédiate du cabinet, confirmée.
    await page.getByRole("button", { name: "Gérer les disponibilités" }).click();
    await expect(page.getByRole("heading", { name: "Disponibilités", exact: true })).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "Fermer jusqu’à nouvel ordre" }).click();
    await page.getByRole("dialog").filter({ hasText: "Fermer le cabinet aux réservations" }).getByRole("button", { name: "Fermer" }).click();
    await expect(page.getByText(/cabinet fermé aux nouvelles réservations/i)).toBeVisible({ timeout: 15000 });
    expect((await profile()).cabinetAvailable, "la fermeture doit être enregistrée").toBe(false);

    // CAS 4 — le domicile reste ouvert : les deux modes sont indépendants.
    expect((await profile()).homeAvailable).toBe(original.homeAvailable);

    // CAS 13 — la page publique refuse désormais le cabinet.
    const { slug } = await profile();
    await page.goto(`/reserver/${slug}`);
    await expect(page.getByText("Quelle consultation souhaitez-vous")).toBeVisible({ timeout: 15000 });
    const cabinetOption = page.getByRole("button", { name: /au cabinet/i });
    if (await cabinetOption.count()) await expect(cabinetOption.first()).toBeDisabled();

    // CAS 2 — réouverture immédiate.
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Gérer les disponibilités" }).click();
    await page.getByRole("button", { name: "Ouvrir maintenant" }).click();
    await expect(page.getByText(/cabinet ouvert aux réservations/i).first()).toBeVisible({ timeout: 15000 });
    expect((await profile()).cabinetAvailable).toBe(true);

    // CAS 3 — fermeture programmée sur plusieurs jours, avec réouverture
    // automatique : elle cesse de s'appliquer passé sa date de fin.
    await page.getByRole("button", { name: "Programmer une fermeture" }).click();
    const closureDialog = page.getByRole("dialog", { name: "Programmer une fermeture" });
    // Toute la journée par défaut, et une phrase qui dit ce qui va se passer.
    await expect(closureDialog.getByLabel("Toute la journée")).toBeChecked();
    await closureDialog.getByLabel("Du").fill(inDays(7));
    await closureDialog.getByLabel("Au (dernier jour fermé)").fill(inDays(14));
    await expect(closureDialog.getByTestId("closure-summary")).toContainText("toute la journée");
    await closureDialog.getByRole("button", { name: "Programmer" }).click();

    // CAS 13 bis — message affiché aux clients.
    await page.getByRole("tab", { name: "Message aux clients" }).click();
    await page.getByLabel("Message affiché aux clients").fill("Le cabinet est fermé la semaine prochaine.");
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    // Des rendez-vous déjà pris peuvent tomber hors des plages ouvertes : le
    // praticien doit pouvoir enregistrer quand même, en connaissance de
    // cause. Sans cette issue, des horaires devenus faux resteraient faux.
    const horsHoraires = page.getByRole("dialog").filter({ hasText: "Enregistrer malgré des rendez-vous hors horaires" });
    const enregistre = page.getByText(/disponibilités enregistrées/i);
    // L'un ou l'autre selon les rendez-vous en base : attendre le premier
    // qui arrive, plutôt que de regarder trop tôt s'il y a une confirmation.
    await expect(horsHoraires.or(enregistre).first()).toBeVisible({ timeout: 15000 });
    if (await horsHoraires.isVisible()) {
      await expect(horsHoraires).toContainText(/ne sont ni annulés ni déplacés/);
      await horsHoraires.getByRole("button", { name: "Enregistrer quand même" }).click();
    }
    await expect(enregistre).toBeVisible({ timeout: 15000 });

    const saved = await profile();
    const closure = saved.availability.closures.find((item) => item.date === inDays(7));
    expect(closure, "la fermeture programmée doit être enregistrée").toBeDefined();
    expect(closure!.endDate).toBe(inDays(14));
    expect(saved.availability.publicMessage).toContain("fermé la semaine prochaine");

    // Le message apparaît réellement sur la page publique.
    await page.goto(`/reserver/${slug}`);
    await expect(page.getByText("Le cabinet est fermé la semaine prochaine.")).toBeVisible({ timeout: 15000 });

    // Le bonjour de l'accueil annonce la fermeture à venir du cabinet plutôt
    // qu'un simple « ouvert ».
    await page.goto("/dashboard");
    // Carte « Disponibilités du jour » : la tuile du cabinet annonce la
    // fermeture prévue (qu'elle soit verte ou, l'heure passée, rouge) ;
    // celle du domicile n'en dit rien.
    const card = page.getByTestId("dashboard-availability");
    const cabinet = card.locator("li[data-mode='cabinet']");
    await expect(cabinet).toContainText(/fermeture prévue/i, { timeout: 15000 });
    await expect(card.locator("li[data-mode='home']")).not.toContainText(/fermeture prévue/i);
  } finally {
    await restore(original);
  }
});

test("fermer quelques heures et ajouter une ouverture depuis la fenêtre", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "User" SET permissions = ARRAY['MANAGE_PUBLIC_SETTINGS'] WHERE email = ${EMAIL}`;
  const original = await profile();

  try {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Gérer les disponibilités" }).click();
    await expect(page.getByRole("heading", { name: "Disponibilités", exact: true })).toBeVisible({ timeout: 15000 });
    await page.getByRole("tab", { name: /Fermetures et ouvertures/ }).click();
    await expect(page.getByTestId("closures-help")).toBeVisible();

    // Fermeture de quelques heures, un seul jour.
    await page.getByRole("button", { name: "Programmer une fermeture" }).click();
    const closureDialog = page.getByRole("dialog", { name: "Programmer une fermeture" });
    await closureDialog.getByLabel("Du").fill(inDays(21));
    await closureDialog.getByLabel("Au (dernier jour fermé)").fill(inDays(21));
    await closureDialog.getByLabel("Toute la journée").uncheck();
    await closureDialog.getByLabel("Fermé de").fill("12:00");
    await closureDialog.getByLabel("À", { exact: true }).fill("14:30");
    await closureDialog.getByRole("button", { name: "Programmer" }).click();
    await expect(page.getByText(/de 12:00 à 14:30/)).toBeVisible();

    // Ouverture exceptionnelle ajoutée sans passer par l'agenda.
    await page.getByRole("button", { name: "Ajouter une ouverture" }).click();
    const openingDialog = page.getByRole("dialog", { name: "Ajouter une ouverture" });
    await openingDialog.getByLabel("Le", { exact: true }).fill(inDays(22));
    await openingDialog.getByLabel("Ouvert de").fill("19:00");
    await openingDialog.getByLabel("À", { exact: true }).fill("21:00");
    await openingDialog.getByRole("button", { name: "Ajouter", exact: true }).click();
    await expect(page.getByRole("list", { name: "Ouvertures exceptionnelles" })).toContainText("19:00 – 21:00");

    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    const horsHoraires = page.getByRole("dialog").filter({ hasText: "Enregistrer malgré des rendez-vous hors horaires" });
    const enregistre = page.getByText(/disponibilités enregistrées/i);
    await expect(horsHoraires.or(enregistre).first()).toBeVisible({ timeout: 15000 });
    if (await horsHoraires.isVisible()) await horsHoraires.getByRole("button", { name: "Enregistrer quand même" }).click();
    await expect(enregistre).toBeVisible({ timeout: 15000 });

    const saved = (await profile()).availability as Availability & { closures: Array<{ start: string; end: string; date: string; endDate?: string }>; openings?: Array<{ date: string; start: string; end: string }> };
    const closure = saved.closures.find((item) => item.date === inDays(21));
    expect(closure, "la fermeture de quelques heures doit être enregistrée").toMatchObject({ start: "12:00", end: "14:30", endDate: inDays(21) });
    expect(saved.openings?.find((item) => item.date === inDays(22))).toMatchObject({ start: "19:00", end: "21:00" });
  } finally {
    await restore(original);
  }
});
