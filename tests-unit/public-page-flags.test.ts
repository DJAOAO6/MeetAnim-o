import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PUBLIC_PAGE } from "../src/data/public-page";
import { flagsOf, withFlags } from "../src/lib/public-page-flags";

const visible = (config: typeof DEFAULT_PUBLIC_PAGE, id: string) => config.sections.find((section) => section.id === id)?.visible;

test("l'éditeur montre masquée une section dont l'ancien réglage est coupé", () => {
  const shown = withFlags(DEFAULT_PUBLIC_PAGE, { showAddressPublicly: false, showHoursPublicly: true });
  assert.equal(visible(shown, "address"), false);
  assert.equal(visible(shown, "hours"), visible(DEFAULT_PUBLIC_PAGE, "hours"));
  assert.equal(visible(shown, "about"), visible(DEFAULT_PUBLIC_PAGE, "about"));
});

test("la publication reporte l'œil des sections sur les réglages", () => {
  const hidden = { ...DEFAULT_PUBLIC_PAGE, sections: DEFAULT_PUBLIC_PAGE.sections.map((section) => (section.id === "hours" ? { ...section, visible: false } : { ...section, visible: true })) };
  assert.deepEqual(flagsOf(hidden), { showAddressPublicly: true, showHoursPublicly: false });
  // Aller-retour stable : rien de masqué ne réapparaît.
  assert.deepEqual(flagsOf(withFlags(hidden, flagsOf(hidden))), flagsOf(hidden));
});
