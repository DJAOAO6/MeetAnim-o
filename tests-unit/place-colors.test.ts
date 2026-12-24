import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { normalizePlaceColors, normalizeServiceColors, ORIGINAL_PLACE_COLORS, PLACE_SWATCHES, placeColorVariables, placeInkShare, placeSolidShare, solidContrast, worstPlaceContrast } from "@/lib/place-colors";

test("seule une couleur #rrggbb est acceptée", () => {
  assert.deepEqual(normalizePlaceColors(null), ORIGINAL_PLACE_COLORS);
  assert.deepEqual(normalizePlaceColors({ cabinet: "red", home: "#12345", sector: "#123456;}body{display:none" }), ORIGINAL_PLACE_COLORS);
  assert.deepEqual(normalizePlaceColors({ cabinet: "#2F8A72", home: 12, sector: null }), { cabinet: "#2f8a72", home: null, sector: null });
});

test("couleurs par prestation : seulement des #rrggbb, et seulement les prestations du compte", () => {
  for (const raw of [null, undefined, "x", ["#123456"], 3]) assert.deepEqual(normalizeServiceColors(raw), {});
  assert.deepEqual(normalizeServiceColors({ a: "#5D8A3A", b: "red;}", c: 4, d: "#4a63b8" }), { a: "#5d8a3a", d: "#4a63b8" });
  assert.deepEqual(normalizeServiceColors({ a: "#5d8a3a", autre: "#4a63b8" }, ["a"]), { a: "#5d8a3a" });
});

test("la couleur d'origine ne s'enregistre pas : elle suit le thème", () => {
  assert.deepEqual(normalizePlaceColors({ cabinet: "#c86a2b", home: "#4c8190", sector: "#8067b0" }), ORIGINAL_PLACE_COLORS);
  // Mais la couleur d'origine d'un lieu reste un vrai choix pour un autre.
  assert.equal(normalizePlaceColors({ home: "#c86a2b" }).home, "#c86a2b");
  assert.deepEqual(placeColorVariables(ORIGINAL_PLACE_COLORS), {});
});

test("le texte reste lisible dans tous les thèmes, même avec une couleur extrême", () => {
  const extremes = ["#ffffff", "#000000", "#ffff00", "#00ff00", "#0000ff", "#ff00ff", "#808080"];
  for (const color of [...PLACE_SWATCHES.map(({ value }) => value), ...extremes]) {
    const ratio = worstPlaceContrast(color, placeInkShare(color));
    assert.ok(ratio >= 4.5, `${color} : ${ratio.toFixed(2)}`);
  }
});

test("agenda au doigt : le blanc reste lisible sur la couleur pleine", () => {
  const extremes = ["#ffffff", "#000000", "#ffff00", "#00ff00", "#0000ff", "#ff00ff", "#808080"];
  for (const color of [...PLACE_SWATCHES.map(({ value }) => value), ...extremes]) {
    const ratio = solidContrast(color, placeSolidShare(color));
    assert.ok(ratio >= 4.5, `${color} : ${ratio.toFixed(2)}`);
  }
});

test("agenda au doigt : même chose pour les couleurs d'origine des neuf thèmes, en clair et en sombre", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector, body }));
  const shades = (dark: boolean) => blocks.find(({ selector, body }) => body.includes("--place-cabinet-shade:") && selector.includes('[data-theme="dark"]') === dark)!.body;
  const themes = blocks.filter(({ selector, body }) => selector.includes("[data-palette") && /--theme-brand:\s*#/.test(body));
  assert.equal(themes.length, 18);
  for (const { selector, body } of themes) {
    const dark = selector.includes('[data-theme="dark"]');
    for (const [place, token] of [["cabinet", "brand"], ["home", "home"], ["sector", "tour"]]) {
      const color = body.match(new RegExp(`--theme-${token}:\\s*(#[0-9a-fA-F]{6})`))![1];
      const share = Number(shades(dark).match(new RegExp(`--place-${place}-shade:\\s*(\\d+)%`))![1]);
      const ratio = solidContrast(color, share);
      assert.ok(ratio >= 4.5, `${selector.trim().split("\n").pop()} ${place} ${color} : ${ratio.toFixed(2)}`);
    }
  }
});
