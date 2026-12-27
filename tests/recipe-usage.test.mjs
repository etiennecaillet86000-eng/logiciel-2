import test from 'node:test';
import assert from 'node:assert/strict';
import { findRecipeParents } from '../src/modules/restaurant/recipeUsage.mjs';

const recipes = [
  { id: 'prep', nom: 'Fond de sauce', ingredients: [] },
  { id: 'sauce', nom: 'Sauce tomate', ingredients: [{ recetteId: 'prep' }] },
  { id: 'lasagne', nom: 'Lasagnes', ingredients: [{ recetteId: 'sauce' }] },
  { id: 'direct', nom: 'Plat direct', ingredients: [{ recetteId: 'prep' }] },
  { id: 'other', nom: 'Salade', ingredients: [{ ingredientId: 'prep' }] },
];

test('trouve les utilisateurs directs et indirects (incluant les sous-préparations)', () => {
  assert.deepEqual(findRecipeParents('prep', recipes).map(({ recipe, indirect, via }) => ({ id: recipe.id, indirect, via })), [
    { id: 'lasagne', indirect: true, via: ['Sauce tomate'] },
    { id: 'direct', indirect: false, via: [] },
    { id: 'sauce', indirect: false, via: [] },
  ]);
});

test('ne compte pas la recette cible elle-même et ignore les ingrédients', () => {
  const parents = findRecipeParents('prep', recipes);
  assert.equal(parents.some(({ recipe }) => recipe.id === 'prep'), false);
  assert.equal(parents.some(({ recipe }) => recipe.id === 'other'), false);
  assert.deepEqual(findRecipeParents('absente', recipes), []);
});

test('reste cycle-safe et renvoie une seule entrée même si plusieurs chemins atteignent la cible', () => {
  const cyclic = [
    { id: 'target', nom: 'Cible', ingredients: [] },
    { id: 'a', nom: 'A', ingredients: [{ recetteId: 'b' }, { recetteId: 'target' }] },
    { id: 'b', nom: 'B', ingredients: [{ recetteId: 'a' }, { recetteId: 'target' }] },
  ];
  const found = findRecipeParents('target', cyclic);
  assert.deepEqual(found.map(({ recipe }) => recipe.id), ['a', 'b']);
  assert.equal(found.length, 2);
});
