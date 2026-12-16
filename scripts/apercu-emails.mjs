/**
 * Aperçu des e-mails, sans rien envoyer : `npm run emails:apercu`.
 *
 * Écrit chaque e-mail en HTML dans `.claude/captures/emails/`, avec des
 * données fictives, en trois versions (thème par défaut, Sauge, Rose
 * poudré), plus des cas limites (nom long, adresse longue, sans téléphone…).
 * Aucune route, aucune page du logiciel, aucun envoi, aucune base.
 *
 * `npm run emails:apercu -- --captures` : en plus, une capture de chaque
 * e-mail à 640 et 360 px, avec et sans images (Playwright, déjà installé
 * pour les tests).
 */
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

// Les images des e-mails (logo, photo) pointent vers cette adresse, remplacée
// ensuite par les copies locales du dossier `images/`.
const FAKE_APP_URL = "https://apercu.1002pattes.invalid";
process.env.NEXT_PUBLIC_APP_URL = FAKE_APP_URL;

const templates = await import("../src/lib/email/templates.ts");
const { emailThemeOf } = await import("../src/lib/email/identity.ts");
const { DEFAULT_PUBLIC_THEME, presetColors, themePreset } = await import("../src/data/public-page.ts");

const OUT = join(process.cwd(), ".claude", "captures", "emails");
const PHOTO_URL = `${FAKE_APP_URL}/reserver/pauline-faucillon/photo?v=apercu`;

const THEMES = {
  defaut: emailThemeOf(DEFAULT_PUBLIC_THEME),
  sauge: emailThemeOf(presetColors(themePreset("sauge"))),
  "rose-poudre": emailThemeOf(presetColors(themePreset("rose-poudre"))),
};

function identityFor(theme, overrides = {}) {
  return {
    name: "Pauline Faucillon",
    subtitle: "Ostéopathe animalier · PF Ostéo Animale",
    photoUrl: PHOTO_URL,
    initials: "PF",
    theme,
    ...overrides,
  };
}

const appointment = {
  clientFirstName: "Camille",
  animalName: "Filou",
  serviceName: "Ostéopathie canine",
  dateLabel: "Jeudi 17 décembre",
  time: "14:00",
  modeLabel: "Au cabinet",
  locationLabel: "24 rue des Carmes, 76000 Rouen",
  professionalFirstName: "Pauline",
  professionalCompany: "PF Ostéo Animale",
  professionalPhone: "06 12 34 56 78",
  bookingUrl: `${FAKE_APP_URL}/reserver/pauline-faucillon`,
};

const SLOTS = ["Jeudi 17 décembre à 14 h", "Vendredi 18 décembre à 9 h 30", "Samedi 19 décembre à 11 h"];

/** Les 19 e-mails du logiciel, dans l'ordre des maquettes quand elles existent. */
function allEmails(identity) {
  const t = templates;
  return [
    ["01-rdv-confirme", t.appointmentConfirmedClientTemplate({ ...appointment, identity })],
    ["02-demande-envoyee", t.bookingRequestClientTemplate({ ...appointment, identity, totalPrice: 60, reference: "RDV-4F7A2C" })],
    ["03-demande-envoyee-3-horaires", t.bookingRequestClientTemplate({ ...appointment, identity, totalPrice: 60, reference: "RDV-4F7A2C", slotLabels: SLOTS })],
    ["04-rappel-rdv", t.appointmentReminderClientTemplate({ ...appointment, identity, modeLabel: "À domicile", locationLabel: "1 rue des Tilleuls, 76000 Rouen" })],
    ["05-rdv-deplace", t.appointmentRescheduledClientTemplate({ ...appointment, identity, dateLabel: "Mardi 22 décembre", time: "10:30" })],
    ["06-lieu-modifie", t.appointmentPlaceChangedClientTemplate({ ...appointment, identity, locationLabel: "Écurie du Val, 12 chemin des Prés, 76160 Darnétal" })],
    ["07-rdv-annule", t.appointmentCancelledClientTemplate({ ...appointment, identity })],
    ["08-demande-refusee", t.appointmentDeclinedClientTemplate({ ...appointment, identity })],
    ["09-demande-expiree-client", t.requestExpiredClientTemplate({ ...appointment, identity })],
    ["10-relance", t.reminderEmailTemplate({ identity, professionalCompany: "PF Ostéo Animale", followUp: { animalName: "Filou", lastSession: new Date(2026, 5, 10), now: new Date(2026, 11, 16) }, message: "Bonjour Camille,\n\nIl est temps de revoir Filou pour son suivi annuel.\nVous pouvez réserver ici : https://exemple.fr/reserver/pauline-faucillon\n\nPauline" })],
    ["11-pro-nouvelle-demande", t.bookingRequestProfessionalTemplate({ professionalFirstName: "Pauline", clientName: "Camille Martin", clientPhone: "06 98 76 54 32", clientEmail: "camille.martin@example.com", animalName: "Filou", animalSpecies: "Chien", serviceName: "Ostéopathie canine", dateLabel: "Jeudi 17 décembre", time: "14:00", modeLabel: "Au cabinet", locationLabel: "24 rue des Carmes, 76000 Rouen", notes: "Boite de la patte arrière gauche depuis une semaine.", slotLabels: SLOTS })],
    ["12-pro-demande-expiree", t.requestExpiredProfessionalTemplate({ professionalFirstName: "Pauline", clientName: "Camille Martin", animalName: "Filou", slotLabels: SLOTS })],
    ["13-mot-de-passe", t.passwordResetTemplate(`${FAKE_APP_URL}/reinitialiser?jeton=apercu`)],
    ["14-invitation", t.invitationTemplate({ url: `${FAKE_APP_URL}/invitation?jeton=apercu`, organizationName: "PF Ostéo Animale", validityDays: 7 })],
    ["15-code-connexion", t.twoFactorCodeTemplate("482913")],
    ["16-suppression-programmee", t.deletionScheduledTemplate({ organizationName: "PF Ostéo Animale", dateLabel: "15 janvier 2027" })],
    ["17-assistance", t.assistanceStartedTemplate({ organizationName: "PF Ostéo Animale", assistedName: "Pauline Faucillon", reason: "Aide pour importer la liste des clients", untilLabel: "16 h" })],
    ["18-verification-demandee", t.verificationRequestedTemplate({ organizationName: "PF Ostéo Animale", profession: "Ostéopathe animalier", registrationNumber: "RNOA 12345" })],
    ["19-verification-acceptee", t.verificationApprovedTemplate({ organizationName: "PF Ostéo Animale", slug: "pauline-faucillon" })],
    ["20-verification-refusee", t.verificationRejectedTemplate({ organizationName: "PF Ostéo Animale", reason: "Le numéro d'inscription est illisible sur le justificatif." })],
  ];
}

const LONG_NAME = "Marie-Christine Delacroix-Vandenberghe"; // 40 caractères avec l'espace
const LONG_COMPANY = "Cabinet d'ostéopathie animale du Vexin normand";
const LONG_ADDRESS = "Résidence Les Jardins du Belvédère, bâtiment C, escalier 4, 128 avenue du Général-de-Gaulle, 76130 Mont-Saint-Aignan";
const TWENTY_LINES = Array.from({ length: 20 }, (_, i) =>
  i === 0 ? "Bonjour Camille," : i === 19 ? "Pauline" : i === 10 ? "Réservez ici : https://exemple.fr/reserver/pauline-faucillon" : `Ligne ${i + 1} du message : nouvelles de Filou, conseils d'exercices et rappel du suivi.`,
).join("\n");

/** Les cas que la phase 3 demande de vérifier, dans le thème Sauge. */
function edgeCases(theme) {
  const t = templates;
  const longIdentity = identityFor(theme, { name: LONG_NAME, subtitle: `Ostéopathe animalier · ${LONG_COMPANY}`, initials: "MD" });
  return [
    ["nom-40-caracteres", t.appointmentConfirmedClientTemplate({ ...appointment, identity: longIdentity, clientFirstName: LONG_NAME, professionalFirstName: "Marie-Christine", professionalCompany: LONG_COMPANY })],
    ["nom-40-caracteres-pro", t.bookingRequestProfessionalTemplate({ professionalFirstName: "Marie-Christine", clientName: LONG_NAME, clientPhone: "06 98 76 54 32", clientEmail: "marie-christine.delacroix-vandenberghe@example.com", animalName: "Filou", animalSpecies: "Chien", serviceName: "Ostéopathie canine", dateLabel: "Jeudi 17 décembre", time: "14:00", modeLabel: "Au cabinet", locationLabel: "Rouen", notes: "" })],
    ["prestation-longue-3-animaux", t.appointmentConfirmedClientTemplate({ ...appointment, identity: identityFor(theme), animalName: "Filou, Praline et Gribouille", animalCount: 3, serviceName: "Visite de trois animaux : ostéopathie canine, féline et bilan postural complet" })],
    ["prestation-longue-demande", t.bookingRequestClientTemplate({ ...appointment, identity: identityFor(theme), animalName: "Filou, Praline et Gribouille", serviceName: "Visite de trois animaux : ostéopathie canine, féline et bilan postural complet", totalPrice: 165, reference: "RDV-9C1E7B" })],
    ["adresse-longue", t.appointmentConfirmedClientTemplate({ ...appointment, identity: identityFor(theme), locationLabel: LONG_ADDRESS })],
    ["sans-telephone-confirme", t.appointmentConfirmedClientTemplate({ ...appointment, identity: identityFor(theme), professionalPhone: "" })],
    ["sans-telephone-refuse", t.appointmentDeclinedClientTemplate({ ...appointment, identity: identityFor(theme), professionalPhone: "" })],
    ["a-domicile", t.appointmentConfirmedClientTemplate({ ...appointment, identity: identityFor(theme), modeLabel: "À domicile", locationLabel: "1 rue des Tilleuls, 76000 Rouen" })],
    ["relance-20-lignes", t.reminderEmailTemplate({ identity: identityFor(theme), professionalCompany: "PF Ostéo Animale", message: TWENTY_LINES })],
    ["sans-photo", t.appointmentConfirmedClientTemplate({ ...appointment, identity: identityFor(theme, { photoUrl: "" }) })],
  ];
}

/** Les images servies par le logiciel → copies locales, chemin relatif au fichier. */
function localImages(html, depth) {
  const up = "../".repeat(depth);
  return html
    .replaceAll(`${FAKE_APP_URL}/1002-pattes-logo.png`, `${up}images/1002-pattes-logo.png`)
    .replaceAll(PHOTO_URL.replaceAll("&", "&amp;"), `${up}images/photo.jpg`)
    .replaceAll(PHOTO_URL, `${up}images/photo.jpg`);
}

function page(name, email) {
  // L'objet en tête, comme dans une messagerie ; le texte brut en dessous, replié.
  const escape = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return email.html.replace(
    /<body([^>]*)>/,
    `<body$1><!-- aperçu : ${escape(name)} --><div data-apercu style="font:13px/1.4 system-ui,sans-serif;padding:8px 12px;background:#222;color:#fff;">Objet : ${escape(email.subject)}</div>`,
  );
}

await rm(OUT, { recursive: true, force: true });
await mkdir(join(OUT, "images"), { recursive: true });
await copyFile(join(process.cwd(), "public", "1002-pattes-logo.png"), join(OUT, "images", "1002-pattes-logo.png"));
await copyFile(join(process.cwd(), "public", "photos-prestations", "chien.jpg"), join(OUT, "images", "photo.jpg"));

const written = [];
for (const [themeName, theme] of Object.entries(THEMES)) {
  await mkdir(join(OUT, themeName), { recursive: true });
  for (const [name, email] of allEmails(identityFor(theme))) {
    const file = join(OUT, themeName, `${name}.html`);
    await writeFile(file, localImages(page(name, email), 1));
    await writeFile(join(OUT, themeName, `${name}.txt`), `Objet : ${email.subject}\n\n${email.text}\n`);
    written.push(file);
  }
}
await mkdir(join(OUT, "cas-limites"), { recursive: true });
for (const [name, email] of edgeCases(THEMES.sauge)) {
  const file = join(OUT, "cas-limites", `${name}.html`);
  await writeFile(file, localImages(page(name, email), 1));
  await writeFile(join(OUT, "cas-limites", `${name}.txt`), `Objet : ${email.subject}\n\n${email.text}\n`);
  written.push(file);
}

const links = written.map((file) => {
  const path = relative(OUT, file).replaceAll("\\", "/");
  return `<li><a href="${path}">${path}</a></li>`;
});
await writeFile(
  join(OUT, "index.html"),
  `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><title>Aperçu des e-mails</title><body style="font:15px/1.5 system-ui,sans-serif;max-width:720px;margin:32px auto;"><h1>Aperçu des e-mails (rien n'est envoyé)</h1><ul>${links.join("")}</ul></body></html>`,
);
console.log(`${written.length} e-mails écrits dans ${relative(process.cwd(), OUT)} (ouvrir index.html).`);

if (process.argv.includes("--captures")) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  let count = 0;
  for (const file of written) {
    const html = await readFile(file, "utf8");
    // Sans images : comme une messagerie qui les bloque (le texte de remplacement reste).
    const blocked = html.replace(/<img([^>]*?)src="[^"]*"/g, '<img$1src="images/bloquee.png"');
    const blockedFile = file.replace(/\.html$/, ".sans-images.html");
    await writeFile(blockedFile, blocked);
    for (const width of [640, 360]) {
      for (const [suffix, source] of [["", file], [".sans-images", blockedFile]]) {
        const tab = await browser.newPage({ viewport: { width, height: 800 } });
        await tab.goto(pathToFileURL(source).href);
        await tab.screenshot({ path: file.replace(/\.html$/, `.${width}${suffix}.png`), fullPage: true });
        await tab.close();
        count += 1;
      }
    }
  }
  await browser.close();
  console.log(`${count} captures écrites à côté des fichiers HTML.`);
}
