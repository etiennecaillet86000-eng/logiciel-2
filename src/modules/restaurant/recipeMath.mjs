/** Calcul récursif des préparations. Les recettes représentent une unité/portion de sortie. */
export function convertUnitFactor(recipeUnit, baseUnit) {
  const r = String(recipeUnit || '').toLowerCase().trim(), b = String(baseUnit || '').toLowerCase().trim();
  if (r === b) return 1;
  if (['kg','kilo','kilos'].includes(b) && r === 'g') return 0.001;
  if (['l','litre','litres'].includes(b)) {
    if (['ml','millilitre','millilitres'].includes(r)) return 0.001;
    if (['cl','centilitre','centilitres'].includes(r)) return 0.01;
  }
  return null;
}
export function recipeCost(recipeId, recipes, ingredients, stack = []) {
  if (stack.includes(recipeId)) throw new Error('Cycle détecté dans les sous-recettes');
  const recipe = recipes.find((r) => String(r.id) === String(recipeId));
  if (!recipe) return 0;
  const next = [...stack, recipeId];
  return (recipe.ingredients || []).reduce((sum, line) => {
    const quantity = (Number(line.quantite) || 0) / Math.max(0.01, Math.min(1, Number(line.rendementPct ?? 100) / 100));
    if (line.recetteId) return sum + quantity * recipeCost(line.recetteId, recipes, ingredients, next);
    const ing = ingredients.find((i) => String(i.id) === String(line.ingredientId));
    const factor = ing ? convertUnitFactor(line.unite, ing.unite) : null;
    const yieldRatio = Math.max(0.01, Math.min(1, Number(line.rendementPct ?? 100) / 100));
    return sum + (ing && factor !== null ? (quantity / yieldRatio) * factor * (Number(ing.prixUnitaireHT) || 0) : 0);
  }, Number(recipe.consommablesHT) || 0);
}
export function expandRecipeIngredients(recipeId, multiplier, recipes, stack = []) {
  if (stack.includes(recipeId)) throw new Error('Cycle détecté dans les sous-recettes');
  const recipe = recipes.find((r) => String(r.id) === String(recipeId));
  if (!recipe) return [];
  const next = [...stack, recipeId], out = [];
  for (const line of recipe.ingredients || []) {
    const quantity = ((Number(line.quantite) || 0) / Math.max(0.01, Math.min(1, Number(line.rendementPct ?? 100) / 100))) * multiplier;
    if (line.recetteId) out.push(...expandRecipeIngredients(line.recetteId, quantity, recipes, next));
    else if (line.ingredientId) out.push({ ingredientId: line.ingredientId, quantite: quantity });
  }
  return out;
}
export function wouldCreateRecipeCycle(recipeId, candidateId, recipes) {
  if (String(recipeId) === String(candidateId)) return true;
  const reaches = (from, target, seen = new Set()) => {
    if (String(from) === String(target)) return true;
    if (seen.has(String(from))) return false;
    seen.add(String(from));
    const recipe = recipes.find(r => String(r.id) === String(from));
    return (recipe?.ingredients || []).some(line => line.recetteId && reaches(line.recetteId, target, seen));
  };
  return reaches(candidateId, recipeId);
}
