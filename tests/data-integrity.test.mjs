import test from 'node:test';
import assert from 'node:assert/strict';
import { validateImportPayload, assertNoClosedExerciseMutation } from '../src/modules/restaurant/dataIntegrity.mjs';

const base = {
  ingredients: [], recettes: [], fraisFixes: [], mixProduitParCategorie: [], mouvementsStock: [],
  ventesRecettes: [], emprunts: [], associesGerants: [], salaries: [], amortissements: [], familles: [],
  familles: ["Fruits & Légumes"],
  journal: { tickets: [], factures: [], pertes: [], historiquePrix: [], documents: [], encaissementsClients: [] },
  exercices: [{ id: '2026', nom: 'Exercice 2026', dateDebut: '2026-01-01', dateFin: '2026-12-31', statut: 'clos' }],
};

test('accepte la sauvegarde utilisateur et les listes journal optionnelles', () => {
  const payload = { format: 'gestion-resto-local', version: 2, data: { ...base, journal: { tickets: [], documents: [] } }, auxiliary: {} };
  assert.equal(validateImportPayload(payload), payload.data);
});
test('refuse les listes invalides, identifiants dupliqués, nombres non finis, et périodes superposées', () => {
  assert.throws(() => validateImportPayload({ ...base, ingredients: {} }), /ingredients doit être une liste/);
  assert.throws(() => validateImportPayload({ ...base, ingredients: [{ id: '1' }, { id: '1' }] }), /Identifiant dupliqué/);
  assert.throws(() => validateImportPayload({ ...base, ingredients: [{ id: '1', stockInitial: 'NaN' }] }), /Valeur numérique invalide/);
  assert.throws(() => validateImportPayload({ ...base, mouvementsStock: [{ id: 'm1', date: '2026-02-31' }] }), /Date invalide/);
  assert.throws(() => validateImportPayload({ ...base, exercices: [...base.exercices, { id: 'next', nom: '2027', dateDebut: '2026-12-01', dateFin: '2027-12-31', statut: 'ouvert' }] }), /chevauchent/);
});
test('refuse création, modification et suppression d’une écriture dans un exercice clôturé', () => {
  const before = { ...base, mouvementsStock: [{ id: 'm1', date: '2026-06-01', quantite: 1 }] };
  assert.throws(() => assertNoClosedExerciseMutation(before, { ...before, mouvementsStock: [{ ...before.mouvementsStock[0], quantite: 2 }] }), /Exercice clôturé/);
  assert.throws(() => assertNoClosedExerciseMutation(before, { ...before, mouvementsStock: [] }), /Exercice clôturé/);
  assert.throws(() => assertNoClosedExerciseMutation(before, { ...before, mouvementsStock: [...before.mouvementsStock, { id: 'm2', date: '2026-07-01' }] }), /Exercice clôturé/);
  assert.doesNotThrow(() => assertNoClosedExerciseMutation(before, { ...before, mouvementsStock: [...before.mouvementsStock, { id: 'm2', date: '2027-01-01' }] }));
});
test('ne permet pas de modifier la période/statut ni de chevaucher les exercices clôturés, sauf réouverture dédiée', async () => {
  const before = { ...base };
  const { assertExerciseSetUpdate } = await import('../src/modules/restaurant/dataIntegrity.mjs');
  assert.throws(() => assertExerciseSetUpdate(before, { ...base, exercices: [{ ...base.exercices[0], dateFin: '2027-01-01' }] }), /Période de l’exercice clôturé/);
  assert.throws(() => assertExerciseSetUpdate(before, { ...base, exercices: [{ ...base.exercices[0], statut: 'ouvert' }] }), /Réouverture explicite/);
  assert.doesNotThrow(() => assertExerciseSetUpdate(before, { ...base, exercices: [{ ...base.exercices[0], statut: 'ouvert' }] }, { allowReopen: true }));
});

test('historique de sauvegarde validé et compatibilité avec les anciens exports sans historique',()=>{const payload={format:'gestion-resto-local',version:2,data:{...base,journal:{...base.journal}}};assert.doesNotThrow(()=>validateImportPayload(payload));assert.doesNotThrow(()=>validateImportPayload({...payload,data:{...payload.data,auditLog:[{id:'evt-1',date:'2026-11-24T10:00:00.000Z',type:'ventesRecettes',action:'création'}]}}));assert.throws(()=>validateImportPayload({...payload,data:{...payload.data,auditLog:[{id:'evt-2',date:'pas-date',type:'x',action:'y'}]}}),/historique invalide/);});
