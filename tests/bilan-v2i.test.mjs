import test from 'node:test'; import assert from 'node:assert/strict';
import {monthPeriod,customPeriod,balanceSummary,calculerPostesBilan} from '../src/modules/restaurant/bilanMath.mjs';
test('périodes mois calendrier et dates personnalisées',()=>{assert.deepEqual(monthPeriod(2024,2),{start:'2024-02-01',end:'2024-02-29'});assert.equal(monthPeriod(2026,13),null);assert.deepEqual(customPeriod('2026-01-02','2026-01-04'),{start:'2026-01-02',end:'2026-01-04'});assert.equal(customPeriod('2026-02-01','2026-01-01'),null);});
test('créances, dettes fournisseurs et équilibre du bilan',()=>{const b=balanceSummary({documents:[{type:'facture',statut:'En cours de paiement',lines:[{prixHT:100,quantite:1,tva:10}]}],invoices:[{statut:'À payer',lines:[{quantite:1,prixUnitaireHT:50,tva:20}]}],manual:{'Capital et résultat':110,'Trésorerie':20}});assert.equal(b.actif.find(x=>x.name==='Créances clients').amount,110);assert.equal(b.passif.find(x=>x.name==='Dettes fournisseurs').amount,60);assert.equal(b.totalA,130);assert.equal(b.totalP,170);assert.equal(b.equilibre,false);const c=balanceSummary({manual:{'Capital et résultat':20,'Trésorerie':20}});assert.equal(c.equilibre,true);});

test('calcul du bilan : encaissements partiels, factures fournisseurs et soldes de prêt',()=>{
 const result=calculerPostesBilan({
  documents:[{id:'d1',type:'facture',statut:'En cours de paiement',lines:[{prixHT:100,quantite:2,tva:10}]}],
  encaissements:[{factureId:'d1',ttc:55}],
  invoices:[{statut:'À payer',lines:[{prixUnitaireHT:50,quantite:2,tva:20}]},{statut:'Payée',lines:[{prixUnitaireHT:90,quantite:1,tva:20}]}],
  loans:[{nom:'Prêt A',solde:300}],associates:[{name:'A',solde:40}],
 });
 assert.equal(result.actif.find(x=>x.key==='receivables').amount,165);
 assert.equal(result.passif.find(x=>x.key==='supplierDebt').amount,120);
 assert.equal(result.passif.find(x=>x.key==='financialDebt').amount,300);
 assert.equal(result.passif.find(x=>x.key==='associateAccounts').amount,40);
});

test('les montants manuels remplacent les valeurs calculées sans équilibrage artificiel',async()=>{
 const result=calculerPostesBilan({cash:12,manual:{cash:15}});
 assert.equal(result.actif.find(x=>x.key==='cash').amount,15);
 assert.equal(result.totalActif,15);
 assert.equal(result.ecart,15);
});

test('factures fournisseurs non réglées liées à des immobilisations alimentent le compte 404',()=>{
 const b=calculerPostesBilan({invoices:[{statut:'À payer',lines:[{quantite:1,prixUnitaireHT:1000,tva:20,fixedAssetId:'a1'},{quantite:2,prixUnitaireHT:50,tva:20}]}]});
 assert.equal(b.passif.find(x=>x.key==='fixedSupplierDebt').amount,1200);
 assert.equal(b.passif.find(x=>x.key==='supplierDebt').amount,120);
});
test('trésorerie négative est présentée en découvert au passif (519)',()=>{
 const b=calculerPostesBilan({cash:-125.5});
 assert.equal(b.actif.find(x=>x.key==='cash').amount,0);
 assert.equal(b.passif.find(x=>x.key==='overdraft').amount,125.5);
});
