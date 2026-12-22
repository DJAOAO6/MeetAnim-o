#!/usr/bin/env node
/**
 * Suite E2E répartie en plusieurs files qui tournent en même temps.
 *
 * Les tests partagent des données (compte de test, réglages du cabinet) :
 * plusieurs navigateurs sur une même base se gênent. Ici chaque file a sa
 * base, son serveur, sa session et son dossier de résultats ; à l'intérieur
 * d'une file, les tests passent un par un, comme avant. Un fichier de tests
 * n'est jamais coupé entre deux files.
 *
 *   file 1 : animeo_test    port 3100   .next-e2e-build
 *   file 2 : animeo_test_2  port 3101   .next-e2e-file2
 *   file 3 : animeo_test_3  port 3102   .next-e2e-file3
 *
 * Les bases 2 et 3 sont à créer une fois (vides, au nom du même compte que la
 * première). Toutes sont remises à neuf à chaque lancement.
 *
 * Usage :
 *   npm run test:e2e:files                    toute la suite
 *   npm run test:e2e:files -- agenda- accueil les fichiers dont le nom contient un de ces mots
 *   E2E_FILES=2        nombre de files (3 au plus ; moins si la mémoire manque)
 *   E2E_SKIP_BUILD=1   réutiliser le dernier build
 */
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { freemem } from "node:os";
import { join } from "node:path";
import net from "node:net";
import { parse } from "dotenv";

const started = Date.now();
const BUILD = ".next-e2e-build";
const DURATIONS = "tests/.auth/durees-e2e.json";
// Mémoire observée pour un serveur et son navigateur.
const GB_PER_LANE = 0.9;
const minutes = (ms) => `${(ms / 60000).toFixed(1)} min`;
function fail(message) { console.error(`\n✖ ${message}\n`); process.exit(1); }

if (!existsSync(".env.test.local")) fail("Fichier .env.test.local introuvable (voir npm run test:db:setup).");
const testEnv = parse(readFileSync(".env.test.local"));

const asked = Math.min(3, Math.max(1, Number(process.env.E2E_FILES ?? 3)));
const room = Math.max(1, Math.floor(freemem() / 1024 ** 3 / GB_PER_LANE));
const count = process.env.E2E_FILES ? asked : Math.min(asked, room);
if (count < asked) console.log(`Mémoire libre limitée : ${count} file${count > 1 ? "s" : ""} au lieu de ${asked}. Fermer des applications permet d'en lancer plus.`);

function laneEnv(index) {
  const port = 3100 + index;
  const url = new URL(testEnv.DATABASE_URL);
  if (index > 0) url.pathname += `_${index + 1}`;
  return {
    ...process.env, ...testEnv,
    DATABASE_URL: url.toString(),
    E2E_TEST_DATABASE: "1", E2E_COMPILED: "1", E2E_WORKERS: "1",
    E2E_PORT: String(port),
    E2E_WEB_SERVER: `npx next start --port ${port}`,
    E2E_AUTH_STATE: index === 0 ? "tests/.auth/practitioner.json" : `tests/.auth/practitioner-${index + 1}.json`,
    // Même longueur que le dossier d'origine : le chemin est écrit dans le build.
    NEXT_DIST_DIR: index === 0 ? BUILD : `.next-e2e-file${index + 1}`,
    NEXT_PUBLIC_APP_URL: `http://localhost:${port}`,
    CRON_SECRET: process.env.CRON_SECRET ?? "e2e-cron-local",
    // Deux minutes après le démarrage, le planificateur envoyait les relances sous
    // les yeux d'un test. Les tests des tâches de fond appellent /api/cron eux-mêmes.
    SCHEDULER_ENABLED: "0",
    PLAYWRIGHT_JSON_OUTPUT_NAME: `test-results/file-${index + 1}.json`,
  };
}

const portBusy = (port) => new Promise((resolve) => {
  const socket = net.connect({ port, host: "127.0.0.1" });
  socket.once("connect", () => { socket.destroy(); resolve(true); });
  socket.once("error", () => resolve(false));
});
for (let index = 0; index < count; index++) if (await portBusy(3100 + index)) fail(`Un serveur tourne déjà sur le port ${3100 + index}.`);

/* --- fichiers ------------------------------------------------------- */
function specs(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;
    return entry.isDirectory() ? specs(path) : entry.name.endsWith(".spec.ts") ? [path] : [];
  });
}
const filters = process.argv.slice(2);
const files = specs("tests").filter((file) => filters.length === 0 || filters.some((word) => file.includes(word)));
if (files.length === 0) fail("Aucun fichier de tests ne correspond.");
// Les plus longs d'abord, chacun dans la file la moins chargée. Sans durée
// connue, le poids du fichier donne un ordre de grandeur.
const known = existsSync(DURATIONS) ? JSON.parse(readFileSync(DURATIONS, "utf8")) : {};
const weight = (file) => known[file] ?? statSync(file).size * 2;
const lanes = Array.from({ length: Math.min(count, files.length) }, () => ({ files: [], load: 0 }));
for (const file of [...files].sort((a, b) => weight(b) - weight(a))) {
  const lane = lanes.reduce((least, item) => (item.load < least.load ? item : least));
  lane.files.push(file);
  lane.load += weight(file);
}

/* --- build ---------------------------------------------------------- */
if (process.env.E2E_SKIP_BUILD === "1" && existsSync(`${BUILD}/BUILD_ID`)) console.log("↻ Build réutilisé.");
else {
  console.log("⚙ Build de test…");
  const build = spawnSync("npx", ["next", "build"], { stdio: ["ignore", "ignore", "inherit"], env: laneEnv(0), shell: process.platform === "win32" });
  if (build.status !== 0) fail("Le build a échoué.");
}

/** L'adresse du serveur est écrite dans le build : une copie par file, adresse et dossier remplacés. */
function copyBuild(index) {
  const target = laneEnv(index).NEXT_DIST_DIR;
  rmSync(target, { recursive: true, force: true });
  // Les liens vers node_modules sont refaits en jonctions : Windows réserve
  // les liens symboliques aux administrateurs.
  (function copy(from, to) {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      if (entry.name === "cache") continue;
      const source = join(from, entry.name);
      const copied = join(to, entry.name);
      if (entry.isSymbolicLink()) symlinkSync(realpathSync(source), copied, "junction");
      else if (entry.isDirectory()) copy(source, copied);
      else copyFileSync(source, copied);
    }
  })(BUILD, target);
  (function rewrite(folder) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) rewrite(path);
      else if (/\.(js|json|html|rsc|body|meta|txt)$/.test(entry.name)) {
        const text = readFileSync(path, "utf8");
        const next = text.replaceAll("localhost:3100", `localhost:${3100 + index}`).replaceAll(BUILD, target);
        if (next !== text) writeFileSync(path, next);
      }
    }
  })(target);
}
for (let index = 1; index < lanes.length; index++) copyBuild(index);
console.log(`Build prêt (${minutes(Date.now() - started)}).`);

/* --- files ---------------------------------------------------------- */
mkdirSync("test-results", { recursive: true });
mkdirSync("tests/.auth", { recursive: true });
function run(args, env, log) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    child.on("close", (code) => resolve(code ?? 1));
  });
}
const outcomes = await Promise.all(lanes.map(async (lane, index) => {
  const env = laneEnv(index);
  const log = createWriteStream(`test-results/file-${index + 1}.log`);
  // Un ancien résultat ne doit jamais passer pour celui d'aujourd'hui.
  rmSync(env.PLAYWRIGHT_JSON_OUTPUT_NAME, { force: true });
  const begun = Date.now();
  if (await run(["scripts/test-db.mjs"], { ...env, E2E_DATABASE_SUFFIX: index === 0 ? "" : `_${index + 1}` }, log) !== 0) {
    return { index, code: 1, error: "base de test non préparée", time: Date.now() - begun };
  }
  console.log(`→ file ${index + 1} : ${lane.files.length} fichiers`);
  const code = await run(["node_modules/@playwright/test/cli.js", "test", "tests/auth.setup.ts", ...lane.files, "--reporter=line,json", `--output=test-results/file-${index + 1}`], env, log);
  console.log(`✓ file ${index + 1} terminée (${minutes(Date.now() - begun)})`);
  return { index, code, time: Date.now() - begun };
}));

/* --- bilan ---------------------------------------------------------- */
const total = { expected: 0, unexpected: 0, flaky: 0, skipped: 0 };
const failures = [];
const durations = { ...known };
let broken = false;
for (const { index, code, error } of outcomes) {
  const path = `test-results/file-${index + 1}.json`;
  if (error || !existsSync(path)) { broken = true; console.error(`✖ file ${index + 1} : ${error ?? "aucun résultat"} (voir test-results/file-${index + 1}.log)`); continue; }
  const report = JSON.parse(readFileSync(path, "utf8"));
  for (const key of Object.keys(total)) total[key] += report.stats[key];
  if (report.errors.length > 0 || (code !== 0 && report.stats.unexpected === 0)) { broken = true; console.error(`✖ file ${index + 1} : ${report.errors[0]?.message ?? `arrêt anormal (${code})`}`); }
  (function walk(suites) {
    for (const suite of suites) {
      walk(suite.suites ?? []);
      for (const spec of suite.specs ?? []) for (const item of spec.tests) {
        const file = `tests/${spec.file.replaceAll("\\", "/")}`;
        durations[`+${file}`] = (durations[`+${file}`] ?? 0) + item.results.reduce((sum, result) => sum + result.duration, 0);
        if (item.status === "unexpected") failures.push(`${file}:${spec.line} [${item.projectName}] ${spec.title}`);
      }
    }
  })(report.suites);
}
for (const key of Object.keys(durations)) if (key.startsWith("+")) { durations[key.slice(1)] = durations[key]; delete durations[key]; }
if (!broken) writeFileSync(DURATIONS, JSON.stringify(durations, null, 1));

if (failures.length > 0) console.log(`\nÉchecs :\n${failures.map((line) => `  ${line}`).join("\n")}\n\nÀ revoir seuls : npm run test:e2e -- ${[...new Set(failures.map((line) => line.split(":")[0]))].join(" ")}`);
console.log(`\n${total.expected} réussis, ${total.unexpected} en échec, ${total.skipped} ignorés ou non lancés — ${minutes(Date.now() - started)} au total`);
process.exit(broken || total.unexpected > 0 ? 1 : 0);
