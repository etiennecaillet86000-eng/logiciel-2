/** Retrouve toutes les recettes qui utilisent une préparation, directement ou par imbrication. */
export function findRecipeParents(recipeId, recipes = []) {
  const targetId = String(recipeId);
  const parents = [];

  for (const candidate of recipes) {
    if (!candidate?.id || String(candidate.id) === targetId) continue;
    const queue = [{ id: String(candidate.id), path: [String(candidate.id)] }];
    const visited = new Set();
    let foundPath = null;

    while (queue.length && !foundPath) {
      const current = queue.shift();
      if (visited.has(current.id)) continue;
      visited.add(current.id);
      const recipe = recipes.find((item) => String(item?.id) === current.id);
      for (const line of recipe?.ingredients || []) {
        if (!line?.recetteId) continue;
        const childId = String(line.recetteId);
        if (childId === targetId) {
          foundPath = [...current.path, targetId];
          break;
        }
        if (!visited.has(childId) && recipes.some((item) => String(item?.id) === childId)) {
          queue.push({ id: childId, path: [...current.path, childId] });
        }
      }
    }

    if (foundPath) {
      const viaIds = foundPath.slice(1, -1);
      parents.push({
        recipe: candidate,
        indirect: viaIds.length > 0,
        via: viaIds.map((id) => recipes.find((item) => String(item?.id) === id)?.nom).filter(Boolean),
      });
    }
  }

  return parents.sort((a, b) => String(a.recipe.nom || '').localeCompare(String(b.recipe.nom || ''), 'fr'));
}
