import test from 'node:test';
import assert from 'node:assert/strict';
import {purchaseAccountingScenario,loanAssetScenario,calculerTVA} from '../src/modules/restaurant/accountingMath.mjs';
test('achat de stock payé 400 HT + 80 de TVA: actif/passif équilibrés',()=>{const b=purchaseAccountingScenario({ht:400,rate:20});assert.equal(b.stock,400);assert.equal(b.cash,-480);assert.equal(b.vatCredit,80);assert.equal(b.actif,b.passif);assert.equal(b.balanced,true);});
test('TVA achats déclarés diminue le crédit puis crée une dette',()=>{const x=calculerTVA({invoices:[{statut:'Payée',lines:[{prixUnitaireHT:400,quantite:1,tva:20}]}]});assert.equal(x.vatDeductible,80);assert.equal(x.vatPayable,0);assert.equal(x.vatCredit,80);});
test('emprunt finançant une immobilisation et amortissement maintient l’équilibre',()=>{const b=loanAssetScenario({loan:10000,asset:10000,principalPaid:1000,interestPaid:200,annualDepreciation:1000});assert.equal(b.cash,-1200);assert.equal(b.debt,9000);assert.equal(b.netAsset,9000);assert.equal(b.assets,b.liabilitiesAndEquity);assert.equal(b.balanced,true);});
