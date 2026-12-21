import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { customColorVariables, DASHBOARD_THEMES, dashboardTheme, hasCustomColors, migrateRetiredTheme, resolvedColors } from "@/data/dashboard-theme";
import { THEME_PRESETS } from "@/data/public-page";
import { newItemsSince, RELEASE_NOTES } from "@/data/release-notes";
import { THEME_CARDS } from "@/lib/place-colors";

const css = readFileSync("src/app/globals.css", "utf8").replace(/\r\n/g, "\n");

/** Les variables d'un bloc de thème, relues dans la vraie feuille de style. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `bloc absent : ${selector}`);
  const body = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...body.matchAll(/--theme-([a-z-]+): ([^;]+);/g)].map((match) => [match[1], match[2]]));
}

const lightBase = block(":root,\n[data-palette]");
const darkBase = block('[data-palette][data-theme="dark"]');

function tokens(id: string, mode: "light" | "dark"): Record<string, string> {
  const light = id === "1002pattes" ? {} : block(`\n[data-palette="${id}"]`);
  const dark = id === "1002pattes" ? {} : block(`[data-palette="${id}"][data-theme="dark"]`);
  // Même ordre que la cascade : le socle sombre l'emporte sur la palette claire.
  return mode === "light" ? { ...lightBase, ...light } : { ...lightBase, ...light, ...darkBase, ...dark };
}

const rgb = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((part) => { const v = part / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const mix = (a: string, share: number, b: string) => `#${rgb(a).map((part, i) => Math.round(part * share + rgb(b)[i] * (1 - share)).toString(16).padStart(2, "0")).join("")}`;

// Texte posé sur fond : 4,5:1.
const TEXT: Array<[string, string[]]> = [
  ["text", ["background", "surface", "surface-alt", "soft", "soft-strong"]],
  ["heading", ["background", "surface", "surface-alt", "soft", "soft-strong"]],
  ["muted", ["background", "surface", "surface-alt", "soft"]],
  ["subtle", ["background", "surface"]],
  ["primary", ["background", "surface", "soft"]],
  ["sidebar-text", ["sidebar", "sidebar-hover"]],
  ["sidebar-active-text", ["sidebar-active-bg"]],
  ["on-accent", ["accent"]],
  ["home-text", ["info-soft"]],
  ["tour-text", ["tour-soft"]],
  ["danger", ["surface", "danger-soft"]],
  ["warning", ["surface", "warning-soft"]],
  ["success", ["surface", "success-soft"]],
];

for (const theme of DASHBOARD_THEMES) for (const mode of ["light", "dark"] as const) {
  test(`thème ${theme.name}, ${mode === "light" ? "clair" : "sombre"} : tout se lit`, () => {
    const t = tokens(theme.id, mode);
    const failures: string[] = [];
    const check = (label: string, a: string, b: string, min: number) => { const ratio = contrast(a, b); if (ratio < min) failures.push(`${label} ${ratio.toFixed(2)} < ${min}`); };
    for (const [text, grounds] of TEXT) for (const ground of grounds) check(`${text}/${ground}`, t[text], t[ground], 4.5);
    check("blanc/bouton", "#ffffff", t.action, 4.5);
    // Le bouton se détache de la carte, l'élément actif du menu.
    check("bouton/carte", t.action, t.surface, 2.5);
    // Rendez-vous : le texte dérivé (globals.css, --place-*) sur son fond pastel.
    for (const place of ["brand", "home", "tour"]) check(`rendez-vous ${place}`, mix(t[place], 0.52, t.heading), mix(t[place], 0.15, t.surface), 4.5);
    assert.deepEqual(failures, []);
  });
}

test("les trois lieux de rendez-vous restent distincts dans chaque thème", () => {
  for (const theme of DASHBOARD_THEMES) for (const mode of ["light", "dark"] as const) {
    const t = tokens(theme.id, mode);
    for (const [a, b] of [["brand", "home"], ["brand", "tour"], ["home", "tour"]]) {
      const distance = Math.hypot(...rgb(t[a]).map((part, i) => part - rgb(t[b])[i]));
      assert.ok(distance >= 40, `${theme.name} ${mode} : ${a}/${b} trop proches (${distance.toFixed(0)})`);
    }
  }
});

test("les vignettes et les réglages disent les mêmes couleurs que la feuille de style", () => {
  for (const theme of DASHBOARD_THEMES) for (const mode of ["light", "dark"] as const) {
    const t = tokens(theme.id, mode);
    assert.deepEqual(Object.values(theme[mode]).map((color) => color.toLowerCase()), [t.primary, t.secondary, t.accent], `${theme.name} ${mode}`);
    assert.ok(THEME_CARDS.some(([surface, ink]) => surface === t.surface && ink === t.heading), `${theme.name} ${mode} absent de THEME_CARDS`);
  }
});

test("le logiciel propose les mêmes thèmes que la page de réservation", () => {
  assert.deepEqual(DASHBOARD_THEMES.map((theme) => theme.name), THEME_PRESETS.map((preset) => preset.name));
});

test("un thème suit le mode clair ou sombre ; une couleur choisie à la main reste", () => {
  const sage = { palette: "sauge" as const, ...dashboardTheme("sauge").light };
  assert.equal(hasCustomColors(sage), false);
  assert.deepEqual(resolvedColors(sage, true), dashboardTheme("sauge").dark);
  assert.deepEqual(customColorVariables(sage, true), {});
  const custom = { ...sage, primaryColor: "#123456" };
  assert.equal(hasCustomColors(custom), true);
  assert.equal(resolvedColors(custom, true).primaryColor, "#123456");
  assert.equal(customColorVariables(custom, true)["--theme-action"], "#123456");
});

test("les anciens thèmes passent au plus proche, sans perdre une couleur choisie", () => {
  assert.equal(migrateRetiredTheme({ palette: "classic", primaryColor: "#2F7A6E" })?.palette, "prairie");
  assert.equal(migrateRetiredTheme({ palette: "classic", primaryColor: "#3b82f6" })?.palette, "bord-de-mer");
  assert.equal(migrateRetiredTheme({ palette: "classic", primaryColor: "#8B5CF6" })?.palette, "bruyere");
  assert.equal(migrateRetiredTheme({ palette: "classic", primaryColor: "#123456" })?.primaryColor, "#123456");
  assert.equal(migrateRetiredTheme({ palette: "1002pattes" }), null);
});

test("« Voir plus » montre ce qui est nouveau depuis l'onglet ouvert", () => {
  const notes = [{ id: "c", items: ["3"] }, { id: "b", items: ["2a", "2b"] }, { id: "a", items: ["1"] }];
  assert.deepEqual(newItemsSince(notes, "a"), ["3", "2a", "2b"]);
  assert.deepEqual(newItemsSince(notes, "c"), []);
  assert.deepEqual(newItemsSince(notes, null), ["3"]);
  assert.equal(new Set(RELEASE_NOTES.map((note) => note.id)).size, RELEASE_NOTES.length);
});

test("rien ne s'agrandit à l'ouverture : les lettres ne bougent pas", () => {
  const openings = [...css.matchAll(/@keyframes (anim-[a-z-]+) \{([^\n]*)\}/g)];
  assert.ok(openings.length >= 10);
  for (const [, name, body] of openings) assert.doesNotMatch(body, /scale/, name);
});
