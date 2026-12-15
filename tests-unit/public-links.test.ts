import { strict as assert } from "node:assert";
import { test } from "node:test";
import { safeHttpUrl } from "../src/lib/public-links";

// Page de réservation « couverture » : site et réseaux deviennent des liens.
test("une adresse sans schéma reçoit https://", () => {
  assert.equal(safeHttpUrl("instagram.com/pauline"), "https://instagram.com/pauline");
  assert.equal(safeHttpUrl("  www.pf-osteo.fr "), "https://www.pf-osteo.fr/");
});

test("http et https passent tels quels", () => {
  assert.equal(safeHttpUrl("https://www.facebook.com/pf.osteo"), "https://www.facebook.com/pf.osteo");
  assert.equal(safeHttpUrl("http://pf-osteo.fr/contact"), "http://pf-osteo.fr/contact");
  assert.equal(safeHttpUrl("HTTPS://LinkedIn.com/in/pauline"), "https://linkedin.com/in/pauline");
});

test("javascript:, data: et les autres schémas sont refusés", () => {
  assert.equal(safeHttpUrl("javascript:alert(1)"), null);
  assert.equal(safeHttpUrl("JavaScript:alert(1)"), null);
  assert.equal(safeHttpUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(safeHttpUrl("mailto:pauline@exemple.fr"), null);
  assert.equal(safeHttpUrl("ftp://exemple.fr"), null);
});

test("ce qui ne s'analyse pas comme une adresse web est refusé", () => {
  assert.equal(safeHttpUrl(""), null);
  assert.equal(safeHttpUrl(null), null);
  assert.equal(safeHttpUrl("pauline"), null);
  assert.equal(safeHttpUrl("mon site"), null);
  assert.equal(safeHttpUrl("https://"), null);
  assert.equal(safeHttpUrl("https://user:secret@exemple.fr"), null);
});
