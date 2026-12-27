import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCategoryStats, categoryForRecipe, hasResolvableComposition, UNASSIGNED_CATEGORY } from '../src/modules/restaurant/simulateurCategories.mjs';

const stat = (categorie, foodCostPercent = 20, margePercent = 80) => ({ recette: { categorie }, foodCostPercent, margePercent });

test('le tableau de catégories suit l’ordre géré et inclut une nouvelle catégorie', () => {
  const categories = ['Plats / Traiteur', 'Snacking', 'Formule'];
  const rows = buildCategoryStats([stat('Plats / Traiteur'), stat('Formule')], categories);
  assert.deepEqual(rows.map((row) => row.category), categories);
  assert.equal(rows[0].count, 1);
  assert.equal(rows[2].count, 1);
});

test('renommer une catégorie réaffecte le regroupement sans changer la recette', () => {
  const recipe = { categorie: 'Formules' };
  assert.equal(categoryForRecipe(recipe, ['Formules']), 'Formules');
  assert.equal(categoryForRecipe(recipe, ['Formule']), UNASSIGNED_CATEGORY);
  assert.equal(recipe.categorie, 'Formules');
});

test('une recette classée Formule est comptée, même si sa composition utilise une autre recette', () => {
  const preparation = { id: 'prep', categorie: 'Préparations', prixVenteTTC: 0, ingredients: [{ ingredientId: 'i' }] };
  const formula = { id: 'f', categorie: 'Formule', prixVenteTTC: 18, ingredients: [{ recetteId: 'prep' }] };
  const recipes = [preparation, formula];
  assert.equal(hasResolvableComposition(formula, recipes, [{ id: 'i' }]), true);
  const rows = buildCategoryStats([stat(formula.categorie)], ['Plats / Traiteur', 'Formule']);
  assert.equal(rows.find((row) => row.category === 'Formule').count, 1);
});

test('catégorie absente du référentiel et catégorie vide aboutissent dans Sans catégorie / Autres', () => {
  const rows = buildCategoryStats([stat('Catégorie supprimée'), stat('')], ['Plats']);
  assert.equal(rows.find((row) => row.category === UNASSIGNED_CATEGORY).count, 2);
});

test('compatibilité transitoire : référentiel vide conserve les libellés historiques', () => {
  assert.equal(categoryForRecipe({ categorie: 'Plats / Traiteur' }, []), 'Plats / Traiteur');
});
