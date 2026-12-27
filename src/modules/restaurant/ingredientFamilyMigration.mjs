const fold = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("fr").replace(/\s+/g, " ");

export function isLegacyDairyFamily(value) {
  return fold(value) === "produits laitiers";
}

/** Canonicalise la famille historique sans supprimer d'autres familles personnalisées. */
export function migrateIngredientFamilies(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  let changed = false;
  const ingredients = Array.isArray(data.ingredients) ? data.ingredients.map((ingredient) => {
    if (!ingredient || typeof ingredient !== "object" || !isLegacyDairyFamily(ingredient.famille)) return ingredient;
    changed = true;
    return { ...ingredient, famille: "B.O.F" };
  }) : data.ingredients;
  const families = Array.isArray(data.familles) ? data.familles.filter((family) => !isLegacyDairyFamily(family)) : [];
  if (!Array.isArray(data.familles) || families.length !== data.familles.length) changed = true;
  if (!families.some((family) => fold(family) === "b.o.f")) {
    families.push("B.O.F");
    changed = true;
  }
  if (!changed) return data;
  return { ...data, ingredients, familles: families };
}
