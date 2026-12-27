import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../src/modules/finance/Comptabilite.tsx',import.meta.url),'utf8');
const bilan=readFileSync(new URL('../src/modules/finance/BilanComptable.tsx',import.meta.url),'utf8');
test('Comptabilité oriente vers le bilan dédié sans maintenir un état dupliqué',()=>{
  assert.match(src,/function Bilan\(\) \{/);
  assert.match(src,/window\.location\.hash="\/bilan-comptable"/);
  assert.match(src,/Ouvrir le bilan comptable complet/);
  assert.match(bilan,/computeBilanSnapshot\(readStore\(\),\{start:periodeAffichee\.start,end:periodeAffichee\.end/);
});
