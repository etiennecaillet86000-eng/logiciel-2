import test from 'node:test';
import assert from 'node:assert/strict';
import { createIngredientRecord } from '../src/modules/restaurant/ingredientCreation.mjs';

test('création avec une famille personnalisée et champs facultatifs vides ne déclenche pas de référence indéfinie', () => {
  const store = {
    nextId: 1,
    ingredients: [],
    journal: { historiquePrix: [] },
  };
  const fields = ['nom', 'unite', 'prixUnitaireHT', 'seuilSecurite', 'stockInitial', 'famille'];
  const ingredient = createIngredientRecord(store, [
    'Boîte carton', 'pièce', 0.25, 0, 0, 'Emballage',
    { allergenes: [], uniteAchat: '', quantiteConditionnement: undefined, uniteConditionnement: '', poidsUnitaire: undefined, rendementPct: 100 },
  ], fields, '2026-12-02');

  assert.equal(ingredient.id, '1');
  assert.equal(ingredient.famille, 'Emballage');
  assert.deepEqual(ingredient.allergenes, []);
  assert.equal(ingredient.uniteAchat, '');
  assert.equal(store.ingredients[0], ingredient);
  assert.deepEqual(store.journal.historiquePrix, [{
    id: '2', ingredientId: '1', date: '2026-12-02', prixHT: 0.25, source: 'manuel', fournisseur: '',
  }]);
  assert.equal(store.nextId, 3);
});
