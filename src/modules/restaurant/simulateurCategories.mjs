/** Utilitaires purs pour relier l'analyse du simulateur aux catégories gérées. */
export const UNASSIGNED_CATEGORY = 'Sans catégorie / Autres';

export function categoryForRecipe(recipe, managedCategories) {
  const label = String(recipe?.categorie || '').trim();
  const configured = managedCategories || [];
  return label && (!configured.length || configured.includes(label)) ? label : UNASSIGNED_CATEGORY;
}

export function buildCategoryStats(stats, managedCategories) {
  const categories = [...(managedCategories || [])];
  const buckets = new Map(categories.map((category) => [category, []]));
  for (const stat of stats || []) {
    const category = categoryForRecipe(stat.recette, categories);
    if (!buckets.has(category)) buckets.set(category, []);
    buckets.get(category).push(stat);
  }
  return [...buckets.entries()].map(([category, subset]) => ({
    category,
    count: subset.length,
    avgFoodCost: subset.length ? subset.reduce((sum, x) => sum + x.foodCostPercent, 0) / subset.length : 0,
    avgMarge: subset.length ? subset.reduce((sum, x) => sum + x.margePercent, 0) / subset.length : 0,
  }));
}

/** Accepte les lignes d'ingrédients et les liens vers des recettes (préparations/formules). */
export function hasResolvableComposition(recipe, recipes, ingredients) {
  if (!(Number(recipe?.prixVenteTTC) > 0)) return false;
  const lines = recipe?.ingredients;
  if (!Array.isArray(lines) || lines.length === 0) return false;
  const recipeIds = new Set((recipes || []).map((item) => item.id));
  const ingredientIds = new Set((ingredients || []).map((item) => item.id));
  return lines.every((line) => line?.recetteId
    ? recipeIds.has(line.recetteId)
    : Boolean(line?.ingredientId) && ingredientIds.has(line.ingredientId));
}

export function categoryOptions(stats, managedCategories) {
  const configured = [...(managedCategories || [])];
  const present = new Set((stats || []).map((stat) => categoryForRecipe(stat.recette, configured)));
  const ordered = [...configured];
  if (present.has(UNASSIGNED_CATEGORY)) ordered.push(UNASSIGNED_CATEGORY);
  if (!configured.length) {
    for (const category of present) if (!ordered.includes(category)) ordered.push(category);
  }
  return ordered;
}
