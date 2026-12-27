import type { Ingredient, Recette, RecetteIngredient } from "../backend.d";

export function fmtEur(n: number): string {
  return `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

export function fmtPct(n: number): string {
  return `${n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

export function coutMatiereHT(
  recette: { id?: string; ingredients: RecetteIngredient[]; consommablesHT: number },
  ingredientsMap: Map<string, Pick<Ingredient, "prixUnitaireHT" | "unite">>,
  recettes: Recette[] = [],
): number {
  const costRecipe = (recipe: { id?: string; ingredients: RecetteIngredient[]; consommablesHT: number }, stack: string[]): number => {
    if (recipe.id && stack.includes(recipe.id)) return 0;
    return recipe.ingredients.reduce((sum, ri) => {
      if (ri.recetteId) {
        const child = recettes.find(r => r.id === ri.recetteId);
        return sum + (child ? ri.quantite * costRecipe(child, [...stack, recipe.id || ""]) : 0);
      }
      const ing = ri.ingredientId ? ingredientsMap.get(ri.ingredientId) : undefined;
      if (!ing) return sum;
      const r = ri.unite.toLowerCase(), b = ing.unite.toLowerCase();
      const factor = r === b ? 1 : b === "kg" && r === "g" ? 0.001 : b === "l" && r === "ml" ? 0.001 : b === "l" && r === "cl" ? 0.01 : null;
      if (factor === null) return sum;
      const yieldRatio = Math.max(1, Math.min(100, Number(ri.rendementPct ?? 100))) / 100;
      return sum + (ri.quantite / yieldRatio) * factor * ing.prixUnitaireHT;
    }, recipe.consommablesHT || 0);
  };
  return costRecipe(recette, []);
}

export function prixHT(prixTTC: number, tauxTVA: number): number {
  return prixTTC / (1 + tauxTVA / 100);
}

export function margeBrute(pHT: number, coutHT: number): number {
  if (pHT === 0) return 0;
  return ((pHT - coutHT) / pHT) * 100;
}

export type { Recette, RecetteIngredient, Ingredient };
