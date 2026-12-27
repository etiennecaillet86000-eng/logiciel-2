let nextKey = 1;
export function makeRecipeLine(line, key) { return { ...line, _key: key ?? `recipe-line-${nextKey++}` }; }
export function makeRecipeLines(lines = []) { return lines.map(makeRecipeLine); }
export function addRecipeLine(lines, line, key) { return [...lines, makeRecipeLine(line, key)]; }
export function updateRecipeLine(lines, key, patch) { return lines.map((line) => line._key === key ? { ...line, ...patch } : line); }
export function removeRecipeLine(lines, key) { return lines.filter((line) => line._key !== key); }
export function moveRecipeLine(lines, key, delta) {
  const index = lines.findIndex((line) => line._key === key);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= lines.length) return lines;
  const next = [...lines];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
export function mergeRecipeLine(lines, line) {
  const same = lines.find((current) => line.recetteId
    ? current.recetteId === line.recetteId
    : !current.recetteId && current.ingredientId === line.ingredientId);
  if (!same) return { lines: addRecipeLine(lines, line), merged: false, key: null };
  return { lines: updateRecipeLine(lines, same._key, { quantite: Number(same.quantite || 0) + Number(line.quantite || 0) }), merged: true, key: same._key };
}
export function stripRecipeLineKeys(lines) { return lines.map(({ _key, ...line }) => line); }
