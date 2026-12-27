import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeImportedBackup, computeBilanSnapshot, defaultBilanPeriod } from '../src/modules/restaurant/bilanSnapshot.mjs';

test('sauvegarde minimale normalisée par le moteur commun du bilan', () => {
  const backup = { format: 'gestion-resto-local', version: 2, data: {
    ingredients: [], recettes: [], ventesRecettes: [], mouvementsStock: [], emprunts: [], amortissements: [], associesGerants: [],
    journal: { tickets: [], factures: [], documents: [], encaissementsClients: [] },
  } };
  const normalized = normalizeImportedBackup(backup);
  const result = computeBilanSnapshot(normalized, { start: '2026-01-01', end: '2026-12-31', now: new Date('2026-11-24T12:00:00Z') });
  assert.equal(result.totalActif, 0);
  assert.equal(result.totalPassif, 0);
  assert.equal(result.ecart, 0);
  assert.equal(result.breakdown.sales, 0);
  assert.equal(result.breakdown.stock, 0);
});
test('clôture crée résultat et bilan d’ouverture strictement identique', async () => {
  const { closeExercise } = await import('../src/modules/restaurant/exerciceMath.mjs');
  const open = { id: '2026', dateDebut: '2026-01-01', dateFin: '2026-12-31', statut: 'ouvert' };
  const totals = { fixedAssets: 10000, stock: 159.78, receivables: 21.02, cash: 0, equity: 18.68, financialDebt: 10000, overdraft: 169.88, vatCredit: 7.76 };
  const closed = closeExercise([open], '2026', 18.68, totals);
  assert.equal(closed.exercices[0].resultat, 18.68);
  assert.equal(closed.next, null);
  assert.deepEqual(closed.exercices[0].closingEntries[1].balances, totals);
  assert.equal(closed.exercices[0].closingEntries[0].account, '120');
});

test('le bilan sans exercice sélectionné est borné à l’année civile courante', () => {
  assert.deepEqual(defaultBilanPeriod('2026-11-30'), { start: '2026-01-01', end: '2026-11-30' });
});
