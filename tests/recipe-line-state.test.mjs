import test from "node:test";
import assert from "node:assert/strict";
import { addRecipeLine, makeRecipeLines, mergeRecipeLine, moveRecipeLine, removeRecipeLine, stripRecipeLineKeys, updateRecipeLine } from "../src/modules/restaurant/recipeLineState.mjs";

test("les lignes recette ont des identifiants stables et des mises à jour isolées", () => {
  let lines = makeRecipeLines([{ ingredientId: "garlic", quantite: 2 }, { ingredientId: "oil", quantite: 3 }, { ingredientId: "salt", quantite: 4 }]);
  const [first, second, third] = lines;
  lines = updateRecipeLine(lines, third._key, { quantite: 9 });
  assert.equal(lines[0]._key, first._key);
  assert.equal(lines[1].quantite, 3);
  assert.equal(lines[2].quantite, 9);
  lines = moveRecipeLine(lines, third._key, -1);
  assert.deepEqual(lines.map((line) => line._key), [first._key, third._key, second._key]);
  lines = removeRecipeLine(lines, third._key);
  assert.deepEqual(lines.map((line) => line._key), [first._key, second._key]);
  assert.equal("_key" in stripRecipeLineKeys(lines)[0], false, "les clés UI ne sont pas persistées");
});

test("ajout fusionne les doublons et conserve une clé de ligne stable", () => {
  const initial = makeRecipeLines([{ ingredientId: "garlic", quantite: 1 }]);
  const result = mergeRecipeLine(initial, { ingredientId: "garlic", quantite: 1 });
  assert.equal(result.merged, true);
  assert.equal(result.lines.length, 1);
  assert.equal(result.lines[0].quantite, 2);
  assert.equal(result.lines[0]._key, initial[0]._key);
  const added = mergeRecipeLine(result.lines, { recetteId: "prep", ingredientId: "", unite: "U", quantite: 1 });
  assert.equal(added.merged, false);
  assert.equal(added.lines.length, 2);
});
