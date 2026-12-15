import { strict as assert } from "node:assert";
import { test } from "node:test";
import { DEFAULT_PUBLIC_THEME, THEME_PRESETS, contrastRatio, mixHex, normalizePublicPage, publicThemeStyle, themeDerivedColors } from "../src/data/public-page";

// Page de réservation « couverture », phase 2 : neuf thèmes, et les pages déjà
// publiées gardent leur allure.
const legacyDefault = { primaryColor: "#a9531c", accentColor: "#e7a64a", backgroundColor: "#f2f3f4", surfaceColor: "#ffffff", textColor: "#1f2933" };

test("le nouveau défaut est le thème 1002 Pattes, sur fond crème", () => {
  assert.equal(DEFAULT_PUBLIC_THEME.preset, "1002-pattes");
  assert.equal(DEFAULT_PUBLIC_THEME.backgroundColor, "#faf5ed");
  assert.equal(normalizePublicPage({}).theme.preset, "1002-pattes");
});

test("sans thème, aux couleurs par défaut d'avant (fond gris #f2f3f4) : 1002 Pattes, en crème", () => {
  const { theme } = normalizePublicPage({ theme: legacyDefault });
  assert.equal(theme.preset, "1002-pattes");
  assert.equal(theme.backgroundColor, "#faf5ed");
});

test("sans thème, couleurs choisies à la main : personnalisé, couleurs intactes", () => {
  const { theme } = normalizePublicPage({ theme: { ...legacyDefault, primaryColor: "#2f7a6e" } });
  assert.equal(theme.preset, "custom");
  assert.equal(theme.primaryColor, "#2f7a6e");
  assert.equal(theme.accentColor, "#e7a64a");
});

test("thème connu : les couleurs viennent du catalogue, pas du JSON enregistré", () => {
  const { theme } = normalizePublicPage({ theme: { preset: "sauge", primaryColor: "#ff0000", backgroundColor: "#000000" } });
  assert.equal(theme.preset, "sauge");
  assert.equal(theme.primaryColor, "#2c4542");
  assert.equal(theme.accentColor, "#ffd8eb");
  assert.equal(theme.backgroundColor, "#faf7ee");
  assert.equal(theme.surfaceColor, "#ffffff");
  assert.equal(theme.textColor, "#1f2933");
});

test("thème personnalisé enregistré : couleurs gardées telles quelles", () => {
  const { theme } = normalizePublicPage({ theme: { preset: "custom", ...legacyDefault, primaryColor: "#123456" } });
  assert.equal(theme.preset, "custom");
  assert.equal(theme.primaryColor, "#123456");
});

test("identifiant inconnu : traité comme une configuration sans thème", () => {
  assert.equal(normalizePublicPage({ theme: { preset: "inconnu", ...legacyDefault } }).theme.preset, "1002-pattes");
  const custom = normalizePublicPage({ theme: { preset: "<script>", ...legacyDefault, accentColor: "#00ff00" } }).theme;
  assert.equal(custom.preset, "custom");
  assert.equal(custom.accentColor, "#00ff00");
});

test("mixHex : part de la première couleur, le reste de la seconde", () => {
  assert.equal(mixHex("#000000", "#ffffff", 0), "#ffffff");
  assert.equal(mixHex("#000000", "#ffffff", 1), "#000000");
  assert.equal(mixHex("#ff0000", "#0000ff", 0.5), "#800080");
});

test("thème personnalisé : couleurs dérivées calculées à partir de la principale et du fond", () => {
  const derived = themeDerivedColors({ preset: "custom", primaryColor: "#a9531c", backgroundColor: "#faf5ed" });
  assert.equal(derived.tint, mixHex("#a9531c", "#faf5ed", 0.08));
  assert.equal(derived.hill2, mixHex("#a9531c", "#faf5ed", 0.45));
  assert.equal(derived.ink, mixHex("#a9531c", "#1e1b1a", 0.2));
  assert.equal(derived.animals, mixHex("#a9531c", "#1e1511", 0.22));
});

test("les variables de la couverture suivent le thème du catalogue", () => {
  const theme = normalizePublicPage({ theme: { preset: "rose-poudre" } }).theme;
  const style = publicThemeStyle(theme);
  assert.equal(style["--theme-primary"], "#833a57");
  assert.equal(style["--booking-tint"], "#ffd8eb");
  assert.equal(style["--cover-hill-2"], "#ee89bc");
  assert.equal(style["--cover-animals"], "#5e2a40");
});

test("les neuf thèmes : couleur principale lisible sous du texte blanc", () => {
  assert.equal(THEME_PRESETS.length, 9);
  for (const preset of THEME_PRESETS) assert.ok(contrastRatio(preset.primary, "#ffffff") >= 4.5, preset.id);
});
