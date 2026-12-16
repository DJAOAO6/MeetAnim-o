import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as templates from "../src/lib/email/templates";
import { PLATFORM_THEME, appUrl, dateCard, timeLabel } from "../src/lib/email/design";
import { TRAP, renderAll, trapIdentity } from "./email-fixtures";

// Nouvelle mise en page des e-mails (décembre 2026) : ce que les messageries
// affichent de façon fiable, et rien de ce qu'un client a écrit ne passe tel
// quel dans le HTML.
const identity = trapIdentity(PLATFORM_THEME);
const all = [...renderAll(templates), ...renderAll(templates, identity).map(([name, email]) => [`${name} (identité)`, email] as const)];

test("les 19 gabarits : ni SVG, ni data:, ni flex, ni grid, ni position", () => {
  assert.equal(renderAll(templates).length, 19);
  for (const [name, { html }] of all) {
    for (const forbidden of ["<svg", "data:", "display:flex", "display:grid", "position:"]) {
      assert.ok(!html.includes(forbidden), `${name} contient ${forbidden}`);
    }
  }
});

test("pas de bannière, et pas d'autre image que le logo et la photo du professionnel", () => {
  const allowed = new Set([`${appUrl()}/1002-pattes-logo.png`, identity.photoUrl.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")]);
  for (const [name, { html }] of all) {
    assert.ok(!/banni[eè]re/i.test(html), `${name} mentionne une bannière`);
    for (const [, src] of html.matchAll(/<img[^>]*\ssrc="([^"]*)"/g)) {
      assert.ok(allowed.has(src), `${name} : image inattendue ${src}`);
    }
  }
});

test("une valeur avec <script> ou des guillemets est échappée, identité comprise", () => {
  for (const [name, { html }] of all) {
    assert.ok(!html.includes("<script"), `${name} laisse passer <script>`);
    assert.ok(!html.includes(`"x"`), `${name} laisse passer des guillemets`);
  }
  const confirmed = templates.appointmentConfirmedClientTemplate({
    identity, clientFirstName: "Camille", animalName: "Nova", serviceName: "Ostéopathie", dateLabel: "Lundi 22 décembre", time: "10:30",
    modeLabel: "À domicile", locationLabel: "", professionalFirstName: "Pauline", professionalCompany: "PF", professionalPhone: "", bookingUrl: "https://exemple.fr",
  }).html;
  assert.ok(confirmed.includes("Pauline &lt;script&gt;"), "nom échappé");
  assert.ok(confirmed.includes("Ostéopathe &quot;animalier&quot;"), "sous-titre échappé");
  assert.ok(confirmed.includes(`src="https://exemple.fr/photo.jpg?a=&quot;b&quot;&lt;script&gt;`), "adresse de la photo échappée");
  assert.ok(!confirmed.includes(TRAP));
});

test("timeLabel : heures pleines, demi-heures, le reste inchangé", () => {
  assert.equal(timeLabel("14:00"), "14 h");
  assert.equal(timeLabel("09:30"), "9 h 30");
  assert.equal(timeLabel("matin"), "matin");
  assert.equal(timeLabel(""), "");
});

test("dateCard : date illisible sans feuille de calendrier ; « 1er » donne 1", () => {
  const unparsed = dateCard(PLATFORM_THEME, { dateLabel: "bientôt", time: "10:00" });
  assert.ok(unparsed.includes("bientôt à 10 h"));
  assert.ok(!unparsed.includes(`width="80"`), "pas de feuille de calendrier");

  const first = dateCard(PLATFORM_THEME, { dateLabel: "Jeudi 1er janvier 2027", time: "09:30" });
  assert.ok(first.includes(`width="80"`), "feuille de calendrier présente");
  assert.match(first, />janvier</);
  assert.match(first, />1</);
  assert.ok(!/>1er</.test(first));
  assert.ok(first.includes("Jeudi 1er janvier 2027 à 9 h 30"));
});

test("photo absente ou bloquée : les initiales dans le rond", () => {
  const params = { clientFirstName: "Camille", animalName: "Nova", serviceName: "Ostéopathie", dateLabel: "Lundi 22 décembre", time: "10:30", modeLabel: "À domicile", locationLabel: "", professionalFirstName: "Pauline", professionalCompany: "PF", professionalPhone: "", bookingUrl: "https://exemple.fr" };
  const base = { name: "Pauline Faucillon", subtitle: "Ostéopathe", initials: "PF", theme: PLATFORM_THEME };
  const withPhoto = templates.appointmentConfirmedClientTemplate({ ...params, identity: { ...base, photoUrl: "https://exemple.fr/photo.jpg" } }).html;
  assert.match(withPhoto, /<img src="https:\/\/exemple\.fr\/photo\.jpg"[^>]*alt="PF"/, "texte de remplacement : les initiales");
  const withoutPhoto = templates.appointmentConfirmedClientTemplate({ ...params, identity: { ...base, photoUrl: "" } }).html;
  assert.ok(!withoutPhoto.includes("<img"), "pas d'image");
  assert.match(withoutPhoto, />PF<\/td>/);
});
