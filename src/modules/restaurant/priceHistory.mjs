export function sortedPriceHistory(rows = [], ingredientId) {
  return rows.filter(x => String(x.ingredientId) === String(ingredientId))
    .map(x => ({ ...x, date: String(x.date || '').slice(0, 10), prixHT: Number(x.prixHT ?? x.prixUnitaireHT) || 0,
      source: x.source || (x.factureId ? 'facture' : 'manuel'), fournisseur: x.fournisseur || '' }))
    .sort((a,b) => a.date.localeCompare(b.date) || String(a.id || '').localeCompare(String(b.id || '')));
}
export function appendPriceChange(history, entry) {
  return [...history, { ...entry, source: entry.source || (entry.factureId ? 'facture' : 'manuel') }];
}
export function latestPrice(history, ingredientId, beforeDate = '9999-12-31') {
  return sortedPriceHistory(history, ingredientId).filter(x => x.date <= beforeDate).at(-1) || null;
}
export function priceVariation(history, ingredientId, days = 90, today = new Date().toISOString().slice(0,10)) {
  const current = latestPrice(history, ingredientId, today);
  const cutoff = new Date(`${today}T00:00:00Z`); cutoff.setUTCDate(cutoff.getUTCDate() - days);
  const series = sortedPriceHistory(history, ingredientId).filter(x => x.date <= today);
  const start = latestPrice(history, ingredientId, cutoff.toISOString().slice(0,10)) || series.find(x => x.date > cutoff.toISOString().slice(0,10)) || null;
  if (!current || !start || !start.prixHT) return { start, current, variationPct: null };
  return { start, current, variationPct: (current.prixHT - start.prixHT) / start.prixHT * 100 };
}
export function simplePricePolyline(rows, width = 280, height = 72) {
  if (!rows.length) return '';
  const values = rows.map(x => Number(x.prixHT) || 0), min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
  return values.map((v, i) => `${values.length < 2 ? width / 2 : 8 + i * (width - 16) / (values.length - 1)},${height - 8 - (v - min) / range * (height - 16)}`).join(' ');
}
