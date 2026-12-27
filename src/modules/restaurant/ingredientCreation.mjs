import { migrateIngredientFamilies } from './ingredientFamilyMigration.mjs';

/** Create and store an ingredient with its initial manually-entered price entry. */
export function createIngredientRecord(store, args, fields, date = new Date().toISOString().slice(0, 10)) {
  const row = { id: String(store.nextId++) };
  fields.forEach((field, index) => {
    const value = args[index];
    if (value !== null && value !== undefined) row[field] = value;
  });
  if (args[6] && typeof args[6] === 'object') Object.assign(row, args[6]);
  if (row.famille) {
    row.famille = migrateIngredientFamilies({ ingredients: [{ famille: row.famille }], familles: [] }).ingredients[0].famille;
  }
  const history = store.journal.historiquePrix || (store.journal.historiquePrix = []);
  history.push({
    id: String(store.nextId++),
    ingredientId: row.id,
    date,
    prixHT: Number(row.prixUnitaireHT) || 0,
    source: 'manuel',
    fournisseur: '',
  });
  store.ingredients.push(row);
  return row;
}
