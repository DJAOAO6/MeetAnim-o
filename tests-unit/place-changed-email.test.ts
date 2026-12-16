import { strict as assert } from "node:assert";
import { test } from "node:test";
import { appointmentPlaceChangedClientTemplate } from "../src/lib/email/templates";

// Recette du 2026-12-15 (QA-03) : le client est prévenu d'un changement de lieu.
const base = {
  clientFirstName: "Camille", animalName: "Nova", serviceName: "Ostéopathie canine", dateLabel: "lundi 22 décembre", time: "10:30",
  modeLabel: "À domicile", locationLabel: "1 Rue du Port, 76600 Le Havre", professionalFirstName: "Morgane", professionalCompany: "Pattes & Sabots", professionalPhone: "", bookingUrl: "https://exemple.fr",
};

test("lieu modifié : nouvel endroit, même date, rien d'autre ne change", () => {
  const message = appointmentPlaceChangedClientTemplate(base);
  assert.match(message.subject, /change de lieu/);
  assert.match(message.text, /La date et l’heure ne changent pas/);
  assert.match(message.text, /Date : lundi 22 décembre à 10 h 30/);
  assert.match(message.text, /Le Havre/);
  assert.ok(message.html.includes("Pattes &amp; Sabots"), "nom du cabinet échappé");
});
