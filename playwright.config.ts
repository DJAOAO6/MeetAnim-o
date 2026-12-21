import { defineConfig, devices } from "@playwright/test";

// Même règle que tests/helpers/base-url.ts, recopiée plutôt qu'importée : ce
// fichier est vérifié par le build de production, dont l'image ne contient
// pas le dossier tests/ (voir .dockerignore).
const E2E_PORT = process.env.E2E_PORT ?? "3100";
const BASE_URL = `http://localhost:${E2E_PORT}`;

// Lancé directement (npx playwright test), Playwright lirait .env.local : les
// tests écriraient dans la base de développement et échoueraient sur ses
// données. Seuls les scripts du projet branchent la base de test.
if (process.env.E2E_TEST_DATABASE !== "1" && !process.env.CI) {
  throw new Error("Tests lancés sans la base de test. Utiliser : npm run test:e2e -- <fichiers> ou npm run test:e2e:rapide -- <fichiers>");
}

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  // Un seul worker : les specs pilotent le même serveur next dev partagé
  // (npm run dev, voir webServer ci-dessous) avec des parcours de
  // réservation réels (chargement de disponibilités, revalidation de
  // créneau). Plusieurs navigateurs parallèles ralentissent suffisamment ce
  // serveur unique pour que ces vérifications réseau, correctes, échouent
  // par pur manque de temps — pas un bug applicatif (diagnostiqué et
  // documenté au fil des Phases 4/5/PROMPT-CALENDRIER). Le `mode: "serial"`
  // posé dans chaque describe ne sérialise qu'à l'intérieur d'un même
  // fichier/projet, pas entre eux : ceci couvre le cas général une bonne
  // fois plutôt que d'empiler des contournements par fichier.
  //
  // E2E_WORKERS : plusieurs navigateurs à la fois, sur demande (voir
  // scripts/e2e-rapide.mjs) — plus rapide sur une version compilée, mais des
  // specs se partagent des données (droits du compte de test) : un échec
  // isolé se revérifie seul avant d'être pris pour un défaut.
  workers: Number(process.env.E2E_WORKERS ?? 1),
  retries: 0,
  // Version compilée (npm run test:e2e:rapide) : la suite qui retrouve les
  // actions serveur par leur nom n'y voit rien — un build ne publie pas ces
  // noms. Elle reste sur le serveur de développement (npm run test:e2e).
  testIgnore: process.env.E2E_EXCLUDE_DEV_ONLY === "1" ? /organization-isolation-actions\.spec\.ts/ : undefined,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [
    // Connexion jouée une fois pour toutes (tests/auth.setup.ts) : les specs
    // qui en dépendent repartent d'une session déjà ouverte, sans consommer
    // le quota de connexions du serveur.
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      // Les specs à session partagée ont leur propre projet ci-dessous.
      testIgnore: /(auth\.setup|dashboard-layout|accessibility-dashboard|responsive-mobile|agenda-touch-drag|public-page-editor|responsive-widths|notifications-toasts|business-profile-geocoding|availability-manager|sidebar-layout|sidebar-behaviour|dashboard-overview|appointment-modal|agenda-slot-selection|paw-cursor|notifications-bell|public-profile-settings|parametres-ux|agenda-slot-touch|practice-mode-dashboard|organization-isolation|organization-isolation-actions|organization-rls|running-dog-notification|agenda-display|agenda-interactions|agenda-events|agenda-responsive|agenda-viewports|appointment-requests-cancel|layout-stacking|clients-map-a11y|availability-modes|exceptional-opening|settings-registration-number|header-search|clients-archive|appointment-visit|agenda-visit|appointment-completion|appointment-auto-complete|slot-options-lock|request-slot-choice|request-expiry|floating-actions-clearance|buttons-feedback|services-cards|client-documents|lot0-correctifs|lot1-tablette|lot2-agenda|lot3-avant|lot3-mobilite|lot5-finitions|compte-parametres|accueil|appointments-manager|client-duplicates|qa-[a-z0-9-]+)\.(spec\.)?ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "chromium-connecte",
      testMatch: /(dashboard-layout|accessibility-dashboard|public-page-editor|responsive-widths|notifications-toasts|business-profile-geocoding|availability-manager|sidebar-layout|sidebar-behaviour|dashboard-overview|appointment-modal|agenda-slot-selection|paw-cursor|notifications-bell|public-profile-settings|parametres-ux|practice-mode-dashboard|organization-isolation|organization-isolation-actions|organization-rls|running-dog-notification|agenda-display|agenda-interactions|agenda-events|agenda-responsive|agenda-viewports|appointment-requests-cancel|layout-stacking|clients-map-a11y|availability-modes|exceptional-opening|settings-registration-number|header-search|clients-archive|appointment-visit|agenda-visit|appointment-completion|appointment-auto-complete|slot-options-lock|request-slot-choice|request-expiry|floating-actions-clearance|buttons-feedback|services-cards|client-documents|lot0-correctifs|lot1-tablette|lot2-agenda|lot3-avant|lot3-mobilite|lot5-finitions|compte-parametres|accueil|appointments-manager|client-duplicates|qa-[a-z0-9-]+)\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], storageState: "tests/.auth/practitioner.json" },
    },
    // Scopé au calendrier (PROMPT-CALENDRIER.md, test attendu #8) plutôt
    // qu'à toute la suite : faire rejouer chaque test deux fois ralentirait
    // sensiblement l'exécution locale sans valeur ajoutée pour les specs qui
    // ne touchent pas au responsive mobile.
    //
    // devices["iPhone 13"] lance WebKit, indisponible dans cet environnement
    // (bibliothèque système manquante — libegl.dll — hors du périmètre de ce
    // travail à corriger) : moteur Chromium conservé, avec seulement le
    // viewport/densité/tactile de l'iPhone 13 repris pour rester fidèle à
    // l'esprit du test demandé (grille sans défilement horizontal, barre
    // d'actions atteignable, à une largeur et une interaction tactile
    // mobiles réelles) sans dépendre d'un moteur absent de la machine.
    {
      name: "mobile-chromium",
      // Parcours public (réservation) : joué en visiteur, sans session — y
      // poser un storageState connecté changerait le parcours testé.
      testMatch: /(schedule-calendar|tour-suggestions)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: devices["iPhone 13"].viewport, deviceScaleFactor: devices["iPhone 13"].deviceScaleFactor, isMobile: true, hasTouch: true },
    },
    {
      name: "mobile-chromium-connecte",
      testMatch: /(agenda-touch-drag|agenda-slot-touch|responsive-mobile)\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport: devices["iPhone 13"].viewport, deviceScaleFactor: devices["iPhone 13"].deviceScaleFactor, isMobile: true, hasTouch: true, storageState: "tests/.auth/practitioner.json" },
    },
  ],
  webServer: {
    // En local, le serveur de développement : les tests suivent le code en
    // cours. En intégration continue, un vrai build déjà compilé (voir
    // .github/workflows/ci.yml) — sinon chaque page serait compilée à la
    // première visite, et les délais des tests mesureraient la compilation.
    command: process.env.E2E_WEB_SERVER ?? `npm run dev -- --port ${E2E_PORT}`,
    url: BASE_URL,
    reuseExistingServer: true,
    // Dossier de compilation à part : voir next.config.ts. Adresse publique
    // alignée sur le port de test : les liens que l'application fabrique
    // (flux d'agenda, lien de réservation) doivent pointer vers ce serveur,
    // pas vers le serveur de développement du port 3000.
    // CRON_SECRET : la route des tâches planifiées, appelée par les tests de
    // suspension d'un espace (le même secret côté test, voir ces specs).
    env: { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR ?? ".next-e2e", NEXT_PUBLIC_APP_URL: BASE_URL, CRON_SECRET: process.env.CRON_SECRET ?? "e2e-cron-local" },
    timeout: 120000,
  },
});
