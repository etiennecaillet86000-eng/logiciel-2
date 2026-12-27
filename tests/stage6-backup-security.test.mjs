import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateBackupPayload, validateImportPayload } from '../src/modules/restaurant/dataIntegrity.mjs';

const valid = {
  ingredients: [{ id: 'i1', nom: 'Farine', prixUnitaireHT: 1, stockInitial: 0 }],
  recettes: [{ id: 'r1', nom: 'Pain', ingredients: [{ ingredientId: 'i1', quantite: 0.5 }] }],
  fraisFixes: [], mixProduitParCategorie: [], mouvementsStock: [{ id: 'm1', ingredientId: 'i1', date: '2026-11-30', quantite: 2 }],
  ventesRecettes: [{ id: 'v1', recetteId: 'r1', date: '2026-11-30', quantite: 1 }], emprunts: [], associesGerants: [], salaries: [], amortissements: [], familles: [],
  exercices: [{ id: 'e1', nom: '2026', dateDebut: '2026-01-01', dateFin: '2026-12-31', statut: 'ouvert' }], exerciceCourantId: 'e1',
  journal: { tickets: [], factures: [], pertes: [], historiquePrix: [], documents: [], encaissementsClients: [] },
};
const backup = (data = valid, version = 3) => ({ format: 'gestion-resto-local', version, data, auxiliary: {} });

test('les sauvegardes v1 sans historique migrent vers v3 sans altérer les données seed', () => {
  const source = structuredClone(valid); delete source.auditLog;
  const migrated = migrateBackupPayload(backup(source, 1));
  assert.equal(migrated.version, 3);
  assert.deepEqual(migrated.data.auditLog, []);
  assert.deepEqual(migrated.data.ingredients, source.ingredients);
  assert.deepEqual(migrated.data.recettes, source.recettes);
  assert.deepEqual(validateImportPayload(migrated), migrated.data);
});

test('refuse les références recette, ingrédient, emprunt et exercice inconnues', () => {
  assert.throws(() => validateImportPayload(backup({ ...valid, mouvementsStock: [{ id: 'm', ingredientId: 'absent', date: '2026-01-01', quantite: 1 }] })), /Référence introuvable.*ingrédient/);
  assert.throws(() => validateImportPayload(backup({ ...valid, ventesRecettes: [{ id: 'v', recetteId: 'absent', date: '2026-01-01', quantite: 1 }] })), /Référence introuvable.*recette/);
  assert.throws(() => validateImportPayload(backup({ ...valid, exerciceCourantId: 'missing' })), /exerciceCourantId/);
  assert.throws(() => validateImportPayload(backup({ ...valid, recettes: [{ id: 'r', ingredients: [{ ingredientId: 'absent', quantite: 1 }] }] })), /Référence introuvable.*ingrédient/);
});

test('refuse les quantités, soldes d’ouverture et montants négatifs ou hors plage sûre', () => {
  assert.throws(() => validateImportPayload(backup({ ...valid, ventesRecettes: [{ id: 'v', recetteId: 'r1', date: '2026-01-01', quantite: -1 }] })), /Valeur négative interdite/);
  assert.throws(() => validateImportPayload(backup({ ...valid, exercices: [{ ...valid.exercices[0], openingBalances: { tresorerie: -10 } }] })), /Valeur négative interdite/);
  assert.throws(() => validateImportPayload(backup({ ...valid, ingredients: [{ id: 'i1', prixUnitaireHT: Number.MAX_VALUE }] })), /Valeur numérique invalide/);
});

test('rejette les sauvegardes incomplètes, inconnues ou aux versions non supportées', () => {
  assert.throws(() => migrateBackupPayload({ format: 'gestion-resto-local', version: 9, data: valid }), /Version.*prise en charge/);
  assert.throws(() => validateImportPayload({ format: 'gestion-resto-local', version: 3 }), /data manquante/);
  assert.throws(() => validateImportPayload(backup({ ...valid, journal: { ...valid.journal, tickets: [{ id: 't', lines: [{ recetteId: 'r-inconnu' }] }] } })), /Référence introuvable.*recette/);
});
