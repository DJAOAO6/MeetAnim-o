import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Check, CircleCheck, MoveRight, Pencil, Plus, Send, Trash2, X } from "lucide-react";
import { actionIconFor } from "../src/components/ui/action-icons";

test("même action, même icône : le premier mot du libellé décide", () => {
  assert.equal(actionIconFor("Enregistrer les disponibilités"), Check);
  assert.equal(actionIconFor("Supprimer l’espace…"), Trash2);
  assert.equal(actionIconFor("Nouveau client"), Plus);
  assert.equal(actionIconFor("Modifier"), Pencil);
  assert.equal(actionIconFor("Relancer"), Send);
  assert.equal(actionIconFor("Décaler"), MoveRight);
  assert.equal(actionIconFor("Marquer comme terminé"), CircleCheck);
});

test("« Annuler » seul ferme sans icône ; « Annuler le rendez-vous » prend la croix", () => {
  assert.equal(actionIconFor("Annuler"), null);
  assert.equal(actionIconFor("Annuler le rendez-vous"), X);
});

test("un mot qui commence pareil ne déclenche rien (« Ajoutez », « Valideur »)", () => {
  assert.equal(actionIconFor("Ajoutez un animal"), null);
  assert.equal(actionIconFor("Valideur"), null);
  assert.equal(actionIconFor("Voir la fiche"), null);
});
