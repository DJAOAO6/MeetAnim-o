import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizePlaceColors, ORIGINAL_PLACE_COLORS, PLACE_SWATCHES, placeColorVariables, placeInkShare, worstPlaceContrast } from "@/lib/place-colors";

test("seule une couleur #rrggbb est acceptée", () => {
  assert.deepEqual(normalizePlaceColors(null), ORIGINAL_PLACE_COLORS);
  assert.deepEqual(normalizePlaceColors({ cabinet: "red", home: "#12345", sector: "#123456;}body{display:none" }), ORIGINAL_PLACE_COLORS);
  assert.deepEqual(normalizePlaceColors({ cabinet: "#2F8A72", home: 12, sector: null }), { cabinet: "#2f8a72", home: null, sector: null });
});

test("la couleur d'origine ne s'enregistre pas : elle suit le thème", () => {
  assert.deepEqual(normalizePlaceColors({ cabinet: "#c86a2b", home: "#4c8190", sector: "#8067b0" }), ORIGINAL_PLACE_COLORS);
  // Mais la couleur d'origine d'un lieu reste un vrai choix pour un autre.
  assert.equal(normalizePlaceColors({ home: "#c86a2b" }).home, "#c86a2b");
  assert.deepEqual(placeColorVariables(ORIGINAL_PLACE_COLORS), {});
});

test("le texte reste lisible dans les quatre thèmes, même avec une couleur extrême", () => {
  const extremes = ["#ffffff", "#000000", "#ffff00", "#00ff00", "#0000ff", "#ff00ff", "#808080"];
  for (const color of [...PLACE_SWATCHES.map(({ value }) => value), ...extremes]) {
    const ratio = worstPlaceContrast(color, placeInkShare(color));
    assert.ok(ratio >= 4.5, `${color} : ${ratio.toFixed(2)}`);
  }
});
