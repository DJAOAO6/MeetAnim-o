#!/usr/bin/env node
/**
 * Suite E2E sur une version compilée du logiciel, plutôt que sur le serveur
 * de développement : chaque page est compilée une fois, pendant le build,
 * au lieu de l'être à la première visite de chaque test. Même base de test
 * et même port que `npm run test:e2e` (voir scripts/e2e.mjs).
 *
 * 1. Build dans un dossier à part (.next-e2e-build) : le serveur de
 *    développement du port 3000 et son dossier .next ne sont pas touchés.
 * 2. `next start` sur le port de test, lancé par Playwright (E2E_WEB_SERVER).
 *
 * Exclue d'office : tests/organization-isolation-actions.spec.ts, qui
 * retrouve les actions serveur par leur nom dans le JavaScript servi — un
 * build ne publie pas ces noms. Elle reste sur `npm run test:e2e`.
 *
 * Usage, depuis PowerShell :
 *   npm run test:e2e:rapide                       toute la suite (sauf l'exception)
 *   npm run test:e2e:rapide -- tests/agenda-*.ts  une sélection
 *   $env:E2E_SKIP_BUILD = "1"; npm run test:e2e:rapide   réutiliser le dernier build
 *   $env:E2E_WORKERS = "2"; npm run test:e2e:rapide      deux navigateurs à la fois
 *
 * Plusieurs navigateurs à la fois vont plus vite, mais certaines specs
 * modifient des données partagées (droits du compte de test, réglages du
 * cabinet) : un échec isolé avec E2E_WORKERS > 1 se revérifie seul
 * (`npm run test:e2e:echecs`) avant d'être pris pour un défaut.
 */
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import net from "node:net";
import { parse } from "dotenv";

if (!existsSync(".env.test.local")) {
  console.error("\n✖ Fichier .env.test.local introuvable. Préparer d'abord la base : npm run test:db:setup\n");
  process.exit(1);
}
const testEnv = parse(readFileSync(".env.test.local"));

const port = Number(process.env.E2E_PORT ?? 3100);
const baseUrl = `http://localhost:${port}`;
const distDir = ".next-e2e-build";

const portBusy = await new Promise((resolve) => {
  const socket = net.connect({ port, host: "127.0.0.1" });
  socket.once("connect", () => { socket.destroy(); resolve(true); });
  socket.once("error", () => resolve(false));
});
if (portBusy) {
  console.error(`\n✖ Un serveur tourne déjà sur le port ${port}. Arrêtez-le, puis relancez : les tests démarrent leur propre serveur sur la base de test.\n`);
  process.exit(1);
}

// L'adresse publique est figée au build (NEXT_PUBLIC_*) : elle doit déjà
// pointer vers le serveur de test, comme pour `npm run test:e2e`.
const serverEnv = {
  ...process.env,
  ...testEnv,
  E2E_TEST_DATABASE: "1",
  NEXT_DIST_DIR: distDir,
  NEXT_PUBLIC_APP_URL: baseUrl,
  CRON_SECRET: process.env.CRON_SECRET ?? "e2e-cron-local",
};
const shell = process.platform === "win32";

if (process.env.E2E_SKIP_BUILD === "1" && existsSync(`${distDir}/BUILD_ID`)) {
  console.log(`↻ Build réutilisé (${distDir}).`);
} else {
  console.log(`⚙ Build de test dans ${distDir}…`);
  const build = spawnSync("npx", ["next", "build"], { stdio: "inherit", env: serverEnv, shell });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const args = process.argv.slice(2);
const result = spawnSync("npx", ["playwright", "test", ...args], {
  stdio: "inherit",
  env: {
    ...serverEnv,
    E2E_WEB_SERVER: `npx next start --port ${port}`,
    E2E_EXCLUDE_DEV_ONLY: "1",
  },
  shell,
});
process.exit(result.status ?? 1);
