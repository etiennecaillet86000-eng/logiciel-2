/** Pure weekly ticket projection calculations. Missing/deleted recipes are ignored and reported. */
export function calculateTicketProjection(ticketTypes = [], recipes = []) {
  const recipeMap = new Map((Array.isArray(recipes) ? recipes : []).map((r) => [String(r.id), r]));
  const days = Array.from({ length: 7 }, (_, day) => ({ day, tickets: 0, caHT: 0, coutMatiere: 0, byType: {} }));
  const types = (Array.isArray(ticketTypes) ? ticketTypes : []).map((type) => {
    let prixHT = 0, coutMatiere = 0;
    const missingRecipeIds = [];
    const recipesWithoutPriceIds = [];
    for (const item of Array.isArray(type.items) ? type.items : []) {
      const recipe = recipeMap.get(String(item.recipeId));
      if (!recipe) { missingRecipeIds.push(String(item.recipeId)); continue; }
      const qty = Math.max(0, Number(item.quantity) || 0);
      if (!Number.isFinite(Number(recipe.prixHT)) || Number(recipe.prixHT) <= 0) recipesWithoutPriceIds.push(String(item.recipeId));
      prixHT += qty * (Number.isFinite(Number(recipe.prixHT)) ? Number(recipe.prixHT) : 0);
      coutMatiere += qty * (Number.isFinite(Number(recipe.coutMatiere)) ? Number(recipe.coutMatiere) : 0);
    }
    const foodCostPct = prixHT > 0 ? coutMatiere / prixHT * 100 : 0;
    const counts = Array.from({ length: 7 }, (_, day) => Math.max(0, Number(type.dailyCounts?.[day]) || 0));
    counts.forEach((count, day) => {
      days[day].tickets += count;
      days[day].caHT += count * prixHT;
      days[day].coutMatiere += count * coutMatiere;
      days[day].byType[type.id] = count;
    });
    return { id: type.id, name: type.name, prixHT, coutMatiere, foodCostPct, counts, missingRecipeIds, recipesWithoutPriceIds };
  });
  const weekly = days.reduce((sum, day) => ({ tickets: sum.tickets + day.tickets, caHT: sum.caHT + day.caHT, coutMatiere: sum.coutMatiere + day.coutMatiere }), { tickets: 0, caHT: 0, coutMatiere: 0 });
  const completeDays = days.map((day) => ({ ...day, ticketMoyenHT: day.tickets > 0 ? day.caHT / day.tickets : 0, foodCostPct: day.caHT > 0 ? day.coutMatiere / day.caHT * 100 : 0 }));
  return { types, days: completeDays, weekly: { ...weekly, ticketMoyenHT: weekly.tickets > 0 ? weekly.caHT / weekly.tickets : 0, foodCostPct: weekly.caHT > 0 ? weekly.coutMatiere / weekly.caHT * 100 : 0 } };
}
