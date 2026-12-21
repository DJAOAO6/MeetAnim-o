import { config } from "dotenv";
import { expect, test } from "./helpers/test";
import { neon } from "./helpers/sql";

config({ path: ".env.local" });

const EMAIL = "praticien-test@pf-osteo-animale.fr";

type StoredPage = { theme: { primaryColor: string; preset?: string }; sections: Array<{ id: string; visible: boolean; title?: string }> };

async function storedPages(): Promise<{ draft: StoredPage | null; published: StoredPage | null }> {
  const sql = neon(process.env.DATABASE_URL!);
  const rows = await sql`SELECT "publicPageDraft" AS draft, "publicPagePublished" AS published, slug FROM "BusinessProfile" LIMIT 1`;
  const row = rows[0] as { draft: StoredPage | null; published: StoredPage | null };
  return { draft: row.draft, published: row.published };
}

async function professionalSlug(): Promise<string> {
  const sql = neon(process.env.DATABASE_URL!);
  const rows = await sql`SELECT slug FROM "BusinessProfile" LIMIT 1`;
  return (rows[0] as { slug: string }).slug;
}

/**
 * La page de démonstration est partagée avec les autres specs publiques :
 * publier une composition et la laisser en place ferait échouer, à juste
 * titre, les tests qui vérifient la présentation d'origine.
 */
// Bio d'origine, remise après le test : il en pose une longue.
let originalBio: string | null = null;

test.afterEach(async () => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "BusinessProfile" SET "publicPageDraft" = NULL, "publicPagePublished" = NULL, "publicPagePublishedAt" = NULL, "showAddressPublicly" = true, "showHoursPublicly" = true`;
  if (originalBio !== null) await sql`UPDATE "BusinessProfile" SET bio = ${originalBio}`;
});

/**
 * Éditeur de page de réservation : brouillon puis publication.
 *
 * Le point le plus important n'est pas que l'éditeur enregistre, mais que le
 * brouillon ne change rien pour les visiteurs tant qu'il n'est pas publié —
 * c'est toute la raison d'avoir deux versions. Le test vérifie donc aussi la
 * page publique entre les deux.
 */
test("composer la page, enregistrer un brouillon invisible des clients, puis publier", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  // Même préparation que les autres specs de réglages publics : le compte de
  // test est praticien, la permission lui est accordée explicitement.
  await sql`UPDATE "User" SET permissions = ARRAY['MANAGE_PUBLIC_SETTINGS'] WHERE email = ${EMAIL}`;
  await sql`UPDATE "BusinessProfile" SET "publicPageDraft" = NULL, "publicPagePublished" = NULL, "publicPagePublishedAt" = NULL, "showAddressPublicly" = true, "showHoursPublicly" = true`;
  // Une bio de 140 caractères au plus devient la phrase de l'en-tête et la
  // carte « À propos » disparaît (refonte « couverture ») : il en faut une
  // longue pour voir son titre renommé.
  originalBio = ((await sql`SELECT bio FROM "BusinessProfile" LIMIT 1`)[0] as { bio: string }).bio;
  await sql`UPDATE "BusinessProfile" SET bio = ${"J’accompagne chiens, chats et chevaux avec une approche douce et personnalisée. Chaque séance commence par un échange sur l’histoire de l’animal, ses habitudes et ses gênes."}`;
  const slug = await professionalSlug();

  // Paramètres › Mise en page.
  await page.goto("/dashboard/parametres?tab=booking-page");
  await expect(page.getByTestId("public-page-preview")).toBeVisible({ timeout: 15000 });

  // Masquer les horaires, renommer « À propos », changer la couleur principale.
  await page.getByTestId("section-hours").getByRole("button", { name: /^Masquer/ }).click();
  await page.getByTestId("section-about").getByRole("button", { name: "À propos", exact: true }).click();
  await page.getByTestId("section-about").getByRole("textbox").fill("Qui suis-je");
  // Phase 2 de la couverture : neuf thèmes, couleurs à la main repliées sous
  // « Personnaliser les couleurs ».
  const sauge = page.getByRole("button", { name: "Sauge" });
  await sauge.click();
  await expect(sauge).toHaveAttribute("aria-pressed", "true");
  await page.getByText("Personnaliser les couleurs, la police et les coins").click();
  await page.getByLabel("Couleur principale").fill("#2f7a6e");

  // Aperçu : ordinateur et téléphone, et le contenu suit.
  await page.getByRole("button", { name: "Téléphone", exact: true }).click();
  await expect(page.getByTestId("public-page-preview")).toBeVisible();

  await expect(page.getByTestId("public-page-preview").getByText("Qui suis-je", { exact: true })).toBeVisible();
  // Le brouillon s'enregistre tout seul, peu après la dernière retouche.
  await expect(page.getByTestId("editor-status")).toHaveText(/brouillon enregistré/i, { timeout: 15000 });

  const afterDraft = await storedPages();
  expect(afterDraft.draft, "le brouillon doit être enregistré").not.toBeNull();
  expect(afterDraft.published, "rien ne doit être publié à ce stade").toBeNull();
  expect(afterDraft.draft!.theme.primaryColor).toBe("#2f7a6e");
  expect(afterDraft.draft!.theme.preset, "une couleur retouchée rend le thème personnalisé").toBe("custom");
  expect(afterDraft.draft!.sections.find((section) => section.id === "hours")!.visible).toBe(false);

  // La page publique n'a pas bougé : les horaires y sont toujours.
  await page.goto(`/reserver/${slug}`);
  await expect(page.getByRole("heading", { name: "Horaires" })).toBeVisible({ timeout: 15000 });

  // Publication.
  // Paramètres › Mise en page.
  await page.goto("/dashboard/parametres?tab=booking-page");
  await expect(page.getByTestId("public-page-preview")).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Publier la mise en page", exact: true }).click();
  await expect(page.getByTestId("editor-status")).toHaveText(/en ligne · publiée/i, { timeout: 15000 });

  const afterPublish = await storedPages();
  expect(afterPublish.published, "la page doit être publiée").not.toBeNull();
  expect(afterPublish.published!.sections.find((section) => section.id === "hours")!.visible).toBe(false);
  expect(afterPublish.published!.sections.find((section) => section.id === "about")!.title).toBe("Qui suis-je");

  // La page publique applique la composition publiée.
  await page.goto(`/reserver/${slug}`);
  await expect(page.getByRole("heading", { name: "Qui suis-je" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Horaires" })).toHaveCount(0);
});

/**
 * Filet de sécurité : après avoir tout personnalisé et publié, on doit pouvoir
 * revenir à la présentation d'origine — sinon on n'ose pas essayer.
 */
test("remettre la présentation d'origine passe par le brouillon, puis la publication", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "User" SET permissions = ARRAY['MANAGE_PUBLIC_SETTINGS'] WHERE email = ${EMAIL}`;
  const slug = await professionalSlug();

  await page.goto("/dashboard/parametres?tab=booking-page");
  await expect(page.getByTestId("public-page-preview")).toBeVisible({ timeout: 15000 });

  // Une personnalisation publiée, puis on la regrette.
  await page.getByTestId("section-hours").getByRole("button", { name: /^Masquer/ }).click();
  await page.getByRole("button", { name: "Publier la mise en page", exact: true }).click();
  await expect(page.getByTestId("editor-status")).toHaveText(/en ligne · publiée/i, { timeout: 15000 });
  expect((await storedPages()).published).not.toBeNull();

  await page.getByRole("button", { name: "Remettre la présentation d’origine" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remettre dans le brouillon" }).click();
  await expect(page.getByText(/présentation d’origine remise dans le brouillon/i)).toBeVisible({ timeout: 15000 });

  await expect(page.getByTestId("editor-status")).toHaveText(/brouillon enregistré/i, { timeout: 15000 });

  // Dans le brouillon seulement : les clients gardent la version publiée.
  const hoursVisible = (stored: StoredPage | null) => stored?.sections.find((section) => section.id === "hours")?.visible ?? true;
  const draftReset = await storedPages();
  expect(hoursVisible(draftReset.draft), "le brouillon est revenu à l'origine").toBe(true);
  expect(hoursVisible(draftReset.published), "rien ne change pour les clients avant la publication").toBe(false);

  await page.getByRole("button", { name: "Publier la mise en page", exact: true }).click();
  await expect(page.getByTestId("editor-status")).toHaveText(/en ligne · publiée/i, { timeout: 15000 });
  expect(hoursVisible((await storedPages()).published)).toBe(true);

  // La page publique retrouve sa présentation d'origine : les horaires sont de retour.
  await page.goto(`/reserver/${slug}`);
  await expect(page.getByRole("heading", { name: "Horaires" })).toBeVisible({ timeout: 15000 });
});

/**
 * Téléphone (A25) : « Modifier » ou « Aperçu ». L'aperçu prend tout l'écran,
 * par-dessus le menu du logiciel et les onglets du bas.
 */
test("sur téléphone, l'aperçu s'ouvre en plein écran et se referme", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "User" SET permissions = ARRAY['MANAGE_PUBLIC_SETTINGS'] WHERE email = ${EMAIL}`;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/parametres?tab=booking-page");
  await expect(page.getByRole("button", { name: "Aperçu", exact: true })).toBeVisible({ timeout: 15000 });
  // Réglages visibles, aperçu replié : pas de miniature illisible sous les réglages.
  await expect(page.getByTestId("public-page-preview")).toBeHidden();

  await page.getByRole("button", { name: "Aperçu", exact: true }).click();
  const overlay = page.getByTestId("editor-fullscreen-preview");
  await expect(overlay).toBeVisible();
  await expect(overlay.getByTestId("public-page-preview")).toBeVisible();
  // Rien du logiciel par-dessus : en haut comme en bas, c'est l'aperçu qu'on touche.
  const covered = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="editor-fullscreen-preview"]');
    const top = document.elementFromPoint(195, 10);
    const bottom = document.elementFromPoint(195, 834);
    return Boolean(root && top && bottom && root.contains(top) && root.contains(bottom));
  });
  expect(covered, "l'aperçu couvre tout l'écran").toBe(true);
  await page.screenshot({ path: "test-results/lot4/a25-apercu-telephone.png" });

  await overlay.getByRole("button", { name: "Modifier" }).click();
  await expect(overlay).toBeHidden();
  await expect(page.getByRole("heading", { name: "Sections de la page" })).toBeVisible();
});

test("ordinateur : réglages à gauche, aperçu à droite", async ({ page }) => {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`UPDATE "User" SET permissions = ARRAY['MANAGE_PUBLIC_SETTINGS'] WHERE email = ${EMAIL}`;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/parametres?tab=booking-page");
  const preview = page.getByTestId("public-page-preview");
  await expect(preview).toBeVisible({ timeout: 15000 });
  const settings = await page.getByRole("heading", { name: "Sections de la page" }).boundingBox();
  const frame = await preview.boundingBox();
  expect(settings && frame && frame.x > settings.x + 200, "l'aperçu est à droite des réglages").toBe(true);
  // Le vrai parcours, pas une imitation : l'étape « Consultation » est là.
  await expect(preview.getByText("Quelle consultation souhaitez-vous ?")).toBeVisible();
  await page.screenshot({ path: "test-results/lot4/a25-editeur-ordinateur.png" });
});

