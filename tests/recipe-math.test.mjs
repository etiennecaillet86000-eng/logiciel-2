import test from 'node:test';
import assert from 'node:assert/strict';
import { recipeCost, expandRecipeIngredients, wouldCreateRecipeCycle } from '../src/modules/restaurant/recipeMath.mjs';
const ingredients = [{ id: 'flour', unite: 'Kg', prixUnitaireHT: 2 }, { id: 'salt', unite: 'Kg', prixUnitaireHT: 1 }];
const recipes = [
  { id: 'base', estSousRecette: true, consommablesHT: 0, ingredients: [{ ingredientId: 'flour', unite: 'g', quantite: 500 }, { ingredientId: 'salt', unite: 'g', quantite: 20 }] },
  { id: 'dish', consommablesHT: 0.5, ingredients: [{ recetteId: 'base', unite: 'U', quantite: 2 }] },
  { id: 'dessert', ingredients: [{ ingredientId: 'flour', unite: 'g', quantite: 100 }] },
];
test('sous-recette propage son coût et développe les besoins stock', () => {
  assert.equal(recipeCost('dish', recipes, ingredients), 2.54);
  assert.deepEqual(expandRecipeIngredients('dish', 2, recipes), [{ ingredientId: 'flour', quantite: 2000 }, { ingredientId: 'salt', quantite: 80 }]);
});
test('détection de cycle directe et indirecte', () => {
  assert.equal(wouldCreateRecipeCycle('base', 'base', recipes), true);
  assert.equal(wouldCreateRecipeCycle('base', 'dish', recipes), true);
  assert.equal(wouldCreateRecipeCycle('base', 'dessert', recipes), false);
});
test('cycle existant refusé par calcul récursif', () => {
  assert.throws(() => recipeCost('a', [{ id: 'a', ingredients: [{ recetteId: 'b', quantite: 1 }] }, { id: 'b', ingredients: [{ recetteId: 'a', quantite: 1 }] }], []), /Cycle détecté/);
});
