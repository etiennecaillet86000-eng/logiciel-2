import test from "node:test";
import assert from "node:assert/strict";
import { migrateBackupPayload } from "../src/modules/restaurant/dataIntegrity.mjs";
import { migrateIngredientFamilies, isLegacyDairyFamily } from "../src/modules/restaurant/ingredientFamilyMigration.mjs";

test("migration remplace les variantes de Produits laitiers et canonicalise les familles", () => {
  const input = { ingredients: [
    { id: "1", famille: "Produits Laitiers" },
    { id: "2", famille: "produits laitiers" },
    { id: "3", famille: "PRODUITS  LAITIERS" },
    { id: "4", famille: "B.O.F" },
  ], familles: ["Produits Laitiers", "B.O.F", "Fruits & Légumes"] };
  const migrated = migrateIngredientFamilies(input);
  assert.deepEqual(migrated.ingredients.map((item) => item.famille), ["B.O.F", "B.O.F", "B.O.F", "B.O.F"]);
  assert.deepEqual(migrated.familles, ["B.O.F", "Fruits & Légumes"]);
  assert.equal(input.ingredients[0].famille, "Produits Laitiers", "migration ne modifie pas l'objet source");
  assert.equal(isLegacyDairyFamily("Produits laitiers"), true);
  assert.equal(migrateIngredientFamilies(migrated), migrated, "migration idempotente");
});

test("import d’une sauvegarde enveloppée applique la migration de famille", () => {
  const input = { format: "gestion-resto-local", version: 3, data: { ingredients: [{ id: "i", famille: "produits laitiers" }], familles: ["Produits laitiers"] } };
  const migrated = migrateBackupPayload(input);
  assert.equal(migrated.data.ingredients[0].famille, "B.O.F");
  assert.deepEqual(migrated.data.familles, ["B.O.F"]);
  assert.equal(input.data.ingredients[0].famille, "produits laitiers");
});
