import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('la route Projections monte Paramétrage et y affiche Projection ticket après les réglages', async () => {
  const app = await read('../src/App.tsx');
  const projections = await read('../src/modules/finance/Projections.tsx');
  const config = await read('../src/modules/finance/projections/TabParametrage.tsx');
  assert.match(app, /"\/projections": Projections/);
  assert.match(projections, /<TabParametrage\s*\/>/);
  assert.match(config, /C — Configuration simulation/);
  assert.match(config, /D — Projection ticket/);
  assert.ok(config.indexOf('data-ocid="parametrage.simulation.ticket_input"') < config.indexOf('D — Projection ticket'));
  assert.ok(config.indexOf('D — Projection ticket') < config.indexOf('E — Paramétrage Mix Produit'));
  assert.equal((config.match(/Les couverts sont projetés/g) ?? []).length, 1);
});

test('Appliquer au ticket moyen écrit dans le même champ partagé, uniquement via le bouton', async () => {
  const config = await read('../src/modules/finance/projections/TabParametrage.tsx');
  const ticket = await read('../src/modules/finance/projections/TabProjectionTicket.tsx');
  assert.match(config, /value=\{safeParams\.ticketMoyen\}/);
  assert.match(config, /updateParams\(\{ ticketMoyen: Number\(e\.target\.value\) \|\| 0 \}\)/);
  assert.match(ticket, /<Button disabled=\{result\.weekly\.tickets === 0\} onClick=\{\(\) => updateParams\(\{ ticketMoyen: Math\.round\(result\.weekly\.ticketMoyenHT \* 100\) \/ 100 \}\)\}>Appliquer au ticket moyen HT<\/Button>/);
});
