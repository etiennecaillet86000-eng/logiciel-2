import { migrateIngredientFamilies } from './ingredientFamilyMigration.mjs';
export function manageCategory(data, kind, action, payload = {}) {
  const collection = kind === 'famille' ? 'familles' : 'categoriesRecettes';
  const categories = [...(data[collection] || [])];
  const label = String(payload.label || '').trim();
  if (action === 'create') {
    if (!label || categories.some(x => x.toLocaleLowerCase('fr') === label.toLocaleLowerCase('fr'))) throw new Error('Libellé vide ou déjà utilisé.');
    categories.push(label);
  } else if (action === 'rename') {
    const from = String(payload.from || ''), i = categories.indexOf(from);
    if (i < 0 || !label) throw new Error('Catégorie introuvable ou nouveau libellé vide.');
    if (categories.some((x, n) => n !== i && x.toLocaleLowerCase('fr') === label.toLocaleLowerCase('fr'))) throw new Error('Ce libellé existe déjà.');
    categories[i] = label;
    if (kind === 'famille') data.ingredients = data.ingredients.map(x => x.famille === from ? { ...x, famille: label } : x);
    else data.recettes = data.recettes.map(x => x.categorie === from ? { ...x, categorie: label } : x);
  } else if (action === 'delete') {
    const from = String(payload.from || ''), target = String(payload.reassignTo || ''), i = categories.indexOf(from);
    if (i < 0 || !target || target === from || !categories.includes(target)) throw new Error('Choisissez une catégorie de réaffectation valide.');
    if (kind === 'famille') data.ingredients = data.ingredients.map(x => x.famille === from ? { ...x, famille: target } : x);
    else data.recettes = data.recettes.map(x => x.categorie === from ? { ...x, categorie: target } : x);
    categories.splice(i, 1);
  } else if (action === 'move') {
    const i = categories.indexOf(String(payload.from || '')), j = i + Number(payload.delta);
    if (i < 0 || j < 0 || j >= categories.length) return data;
    [categories[i], categories[j]] = [categories[j], categories[i]];
  } else throw new Error('Action de catégorie inconnue.');
  data[collection] = categories;
  if (kind === 'famille') return { ...data, ...migrateIngredientFamilies(data) };
  return data;
}
