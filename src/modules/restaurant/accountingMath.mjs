const n = v => Number(v) || 0;
const linesTotal = (lines = [], price = 'prixUnitaireHT') => lines.reduce((acc, l) => {
  const ht = n(l[price]) * n(l.quantite);
  return { ht: acc.ht + ht, vat: acc.vat + ht * n(l.tva) / 100, ttc: acc.ttc + ht * (1 + n(l.tva) / 100) };
}, { ht: 0, vat: 0, ttc: 0 });
export function calculerTVA({invoices=[], tickets=[], documents=[], settlements=[]}={}) {
  const achats = invoices.reduce((a, f) => { const x=linesTotal(f.lines); a.ht+=x.ht; a.vat+=x.vat; a.ttc+=x.ttc; if(['Payée','Payé','Réglée','Réglé'].includes(f.statut)) a.paidTtc+=x.ttc; else a.openTtc+=x.ttc; return a; }, {ht:0,vat:0,ttc:0,paidTtc:0,openTtc:0});
  let vatCollected=0, salesHt=0, ticketTtc=0;
  for (const t of tickets) { ticketTtc+=n(t.totalTTC); for(const l of (t.details||[])){const ttc=n(l.prixUnitaireTTC)*n(l.quantite);const rate=n(l.tauxTVA);const ht=rate===0?ttc:ttc/(1+rate/100);salesHt+=ht;vatCollected+=ttc-ht;} }
  const linked=new Set(documents.map(d=>d.journalTicketId).filter(Boolean));
  for(const d of documents.filter(x=>x.type==='facture'&&!linked.has(x.id))){const x=linesTotal(d.lines||[], 'prixHT');salesHt+=x.ht;vatCollected+=x.vat;}
  for(const e of []) { void e; }
  const settled=settlements.reduce((s,x)=>s+n(x.amount)*(x.type==='refund'?-1:1),0);
  const raw=vatCollected-achats.vat-settled;
  return {vatDeductible:achats.vat,vatCollected,vatPayable:Math.max(0,raw),vatCredit:Math.max(0,-raw),settled, purchaseHt:achats.ht,purchaseTtc:achats.ttc,paidPurchasesTtc:achats.paidTtc,openSupplierTtc:achats.openTtc,ticketTtc,salesHt};
}
export function calculerFluxBilan({invoices=[],tickets=[],documents=[],receipts=[],settlements=[],nonStockExpenseHT=0, otherIncomeHT=0}={}) {
 const vat=calculerTVA({invoices,tickets,documents,settlements});
 const incoming=tickets.reduce((s,t)=>s+n(t.totalTTC),0)+receipts.reduce((s,e)=>s+n(e.ttc),0);
 const vatCashEffect=settlements.reduce((s,x)=>s+(x.type==='refund'?1:-1)*n(x.amount),0);
 return {...vat,cashMovement:incoming-vat.paidPurchasesTtc+vatCashEffect,nonStockExpenseHT:n(nonStockExpenseHT),otherIncomeHT:n(otherIncomeHT)};
}
export function bilanTVA(invoices=[], settlements=[]) {
 const vatDeductible=invoices.reduce((s,f)=>s+linesTotal(f.lines).vat,0);
 const vatCollected=0;
 const paid=settlements.reduce((s,x)=>s+n(x.amount),0);
 const net=vatCollected-vatDeductible+paid;
 return {vatDeductible,vatCollected,vatPayable:Math.max(0,net),vatCredit:Math.max(0,-net)};
}
export function purchaseAccountingScenario({ht=400,rate=20,stockInitially=0,settlement=0}={}) {
 const tva=ht*rate/100, cash=-(ht+tva)-settlement, vatCredit=Math.max(0,tva-settlement);
 const actif=stockInitially+ht+cash+vatCredit;
 return {stock:stockInitially+ht,cash,vatCredit,vatPayable:Math.max(0,settlement-tva),actif,passif:0,balanced:Math.abs(actif)<0.01};
}
export function loanAssetScenario({loan=10000,asset=10000,principalPaid=0,interestPaid=0,annualDepreciation=0}={}) {
 const cash=loan-asset-principalPaid-interestPaid;
 const debt=Math.max(0,loan-principalPaid);
 const netAsset=Math.max(0,asset-annualDepreciation);
 const result=-interestPaid-annualDepreciation;
 return {cash,debt,netAsset,result,assets:cash+netAsset,liabilitiesAndEquity:debt+result,balanced:Math.abs(cash+netAsset-debt-result)<0.01};
}
export const PCG_DETAIL = [
 ['207','Fonds commercial','fixedAssets'],['205','Logiciels','fixedAssets'],['211','Terrains','fixedAssets'],['213','Constructions','fixedAssets'],['215','Installations et matériel','fixedAssets'],['2182','Matériel de transport','fixedAssets'],['2183','Matériel de bureau et informatique','fixedAssets'],['2184','Mobilier','fixedAssets'],['261/271','Titres immobilisés','financialAssets'],['275','Dépôts et cautionnements','financialAssets'],['28x','Amortissements cumulés','depreciation'],['31','Matières premières','stock'],['37','Marchandises','stock'],['411','Clients','receivables'],['44566','TVA déductible','vatCredit'],['44567','Crédit de TVA à reporter','vatCredit'],['486','Charges constatées d’avance','prepaids'],['50','Valeurs mobilières de placement','vmp'],['512','Banque','cash'],['53','Caisse','cash'],['101','Capital social','capital'],['104','Primes','premiums'],['1061','Réserve légale','reserves'],['1068','Autres réserves','reserves'],['110/119','Report à nouveau','retained'],['120/129','Résultat','result'],['13','Subventions d’investissement','grants'],['15','Provisions','provisions'],['164','Emprunts','financialDebt'],['519','Découverts','overdraft'],['455','Comptes courants associés','associateAccounts'],['401','Fournisseurs','supplierDebt'],['404','Fournisseurs d’immobilisations','fixedSupplierDebt'],['421/431','Dettes sociales','socialDebt'],['444/445','Dettes fiscales','taxDebt'],['44551','TVA à décaisser','vatPayable'],['487','Produits constatés d’avance','deferredIncome']
].map(([code,label,key])=>({code,label,key}));
export function compteImmobilisation(nom='') { const s=String(nom).toLowerCase(); if(/logiciel|licence|fonds commercial/.test(s))return /fonds commercial/.test(s)?'207':'205'; if(/terrain/.test(s))return '211';if(/construction|bâtiment/.test(s))return '213';if(/transport|véhicule|voiture/.test(s))return '2182';if(/bureau|informatique|ordinateur/.test(s))return '2183';if(/mobilier|table|chaise/.test(s))return '2184';return '215'; }
