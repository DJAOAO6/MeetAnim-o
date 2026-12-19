import { test } from "node:test";
import assert from "node:assert/strict";
import { initialSettings } from "../src/data/settings";
import { checklistItems } from "../src/components/settings/public-page-checklist";

test("la liste à compléter suit les champs remplis et le mode d'exercice", () => {
  const empty = { ...initialSettings.profile, photo: "", coverPicture: null, tagline: null, bio: "", acceptedPayments: null, website: null, facebook: null, instagram: null, linkedin: null, address: "", city: "", cabinetInstructions: null, parkingInformation: null, practiceMode: "BOTH" as const };
  assert.equal(checklistItems(empty).filter((item) => item.done).length, 0);
  assert.equal(checklistItems(empty).length, 8);

  const filled = { ...empty, tagline: "Ostéopathe", instagram: "https://instagram.com/x", parkingInformation: "Parking devant" };
  assert.deepEqual(checklistItems(filled).filter((item) => item.done).map((item) => item.id), ["tagline", "links", "access"]);

  // Sans cabinet : ni adresse ni accès à demander.
  assert.equal(checklistItems({ ...empty, practiceMode: "HOME_ONLY" as const }).some((item) => item.id === "address"), false);
});
