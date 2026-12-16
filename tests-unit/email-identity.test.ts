import { strict as assert } from "node:assert";
import { test } from "node:test";
import { emailIdentityOf } from "../src/lib/email/identity";
import { PLATFORM_THEME, appUrl } from "../src/lib/email/design";
import { publishedPublicPageOf } from "../src/lib/public-page-published";
import { DEFAULT_PUBLIC_THEME, themePreset } from "../src/data/public-page";
import type { ScopedPrismaClient } from "../src/lib/db";

// Identité du professionnel dans les e-mails aux clients (phase 2) : la page
// publiée, jamais le brouillon ; jamais d'échec.
const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
const professional = { firstName: "Pauline", lastName: "Faucillon", profession: "Ostéopathe animalier", company: "PF Ostéo Animale", slug: "pauline-faucillon", photo: "", logo: "" };

/** Un `db` qui ne connaît que la page publiée (et le brouillon, jamais lu). */
function fakeDb(published: unknown): ScopedPrismaClient {
  return { businessProfile: { findFirst: async () => ({ publicPagePublished: published, publicPageDraft: { theme: { preset: "ciel" } } }) } } as unknown as ScopedPrismaClient;
}
const open = (published: unknown) => () => publishedPublicPageOf(fakeDb(published), async () => true);
const closed = (published: unknown) => () => publishedPublicPageOf(fakeDb(published), async () => false);

test("thème prédéfini : les couleurs du catalogue", async () => {
  const sauge = themePreset("sauge")!;
  const identity = await emailIdentityOf(fakeDb(null), professional, open({ theme: { preset: "sauge" }, sections: [] }));
  assert.deepEqual(identity.theme, { primary: sauge.primary, background: sauge.background, tint: sauge.tint, line: sauge.line, ink: sauge.ink });
  assert.equal(identity.name, "Pauline Faucillon");
  assert.equal(identity.subtitle, "Ostéopathe animalier · PF Ostéo Animale");
  assert.equal(identity.initials, "PF");
});

test("thème personnalisé bien contrasté : sa couleur principale, teintes dérivées", async () => {
  const identity = await emailIdentityOf(fakeDb(null), professional, open({ theme: { ...DEFAULT_PUBLIC_THEME, preset: "custom", primaryColor: "#1f5f8b", backgroundColor: "#f4f7fa" }, sections: [] }));
  assert.equal(identity.theme.primary, "#1f5f8b");
  assert.equal(identity.theme.background, "#f4f7fa");
  assert.notEqual(identity.theme.tint, PLATFORM_THEME.tint);
});

test("couleur principale peu contrastée sur blanc : couleurs 1002 Pattes", async () => {
  const identity = await emailIdentityOf(fakeDb(null), professional, open({ theme: { ...DEFAULT_PUBLIC_THEME, preset: "custom", primaryColor: "#f0c05a" }, sections: [] }));
  assert.deepEqual(identity.theme, PLATFORM_THEME);
});

test("module Page publique fermé : thème par défaut, même avec une page publiée", async () => {
  const identity = await emailIdentityOf(fakeDb(null), professional, closed({ theme: { preset: "sauge" }, sections: [] }));
  assert.deepEqual(identity.theme, PLATFORM_THEME);
});

test("sans photo ni logo : pas d'adresse, les initiales ; avec photo : adresse versionnée, sans identifiant", async () => {
  const without = await emailIdentityOf(fakeDb(null), professional, open(null));
  assert.equal(without.photoUrl, "");
  const withPhoto = await emailIdentityOf(fakeDb(null), { ...professional, photo: JPEG }, open(null));
  assert.match(withPhoto.photoUrl, new RegExp(`^${appUrl().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/reserver/pauline-faucillon/photo\\?v=[0-9a-f]{12}$`));
  const svgOnly = await emailIdentityOf(fakeDb(null), { ...professional, photo: "data:image/svg+xml;base64,PHN2Zy8+", logo: "https://ailleurs.fr/logo.png" }, open(null));
  assert.equal(svgOnly.photoUrl, "", "ni SVG ni adresse externe");
});

test("erreur de base : jamais d'exception, identité aux couleurs 1002 Pattes", async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const identity = await emailIdentityOf(fakeDb(null), { ...professional, photo: JPEG }, async () => { throw new Error("base injoignable"); });
    assert.deepEqual(identity.theme, PLATFORM_THEME);
    assert.equal(identity.name, "Pauline Faucillon");
    assert.equal(identity.photoUrl, "");
  } finally {
    console.error = originalError;
  }
});

test("entreprise identique au nom : pas répétée", async () => {
  const identity = await emailIdentityOf(fakeDb(null), { ...professional, company: "Pauline Faucillon" }, open(null));
  assert.equal(identity.subtitle, "Ostéopathe animalier");
});
