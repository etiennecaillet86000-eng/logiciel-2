import { calculerPostesBilan } from './bilanMath.mjs';
import { calculerTVA, calculerFluxBilan } from './accountingMath.mjs';
import { venteHT, venteCout } from './journalMath.ts';
import { tableauEmprunt, soldeApresMois } from '../../core/utils/loanCalculations.js';
import { dotationsLineairesProrata } from '../../core/utils/depreciation.js';
import { inPeriod } from './exerciceMath.mjs';
import { migrateCommercialDocuments } from './commercialDocuments.mjs';
import { computeCanonicalResult } from './canonicalResult.mjs';

const n=x=>Number(x)||0;
export function defaultBilanPeriod(currentDate = new Date().toISOString().slice(0, 10)) {
 const end=String(currentDate).slice(0,10);
 return {start:`${end.slice(0,4)}-01-01`,end};
}
export function normalizeImportedBackup(obj) {
  const data=obj?.format==='gestion-resto-local'?obj.data:obj?.data||obj;
  if(!data||typeof data!=='object'||Array.isArray(data)) throw new Error('Fichier JSON non reconnu');
  const journal={tickets:[],factures:[],pertes:[],historiquePrix:[],documents:[],encaissementsClients:[],...(data.journal||{})};
  journal.documents=migrateCommercialDocuments(journal.documents);
  return {...data, exercices:Array.isArray(data.exercices)?data.exercices:[], journal, ingredients:Array.isArray(data.ingredients)?data.ingredients:[], recettes:Array.isArray(data.recettes)?data.recettes:[], ventesRecettes:Array.isArray(data.ventesRecettes)?data.ventesRecettes:[], mouvementsStock:Array.isArray(data.mouvementsStock)?data.mouvementsStock:[], emprunts:Array.isArray(data.emprunts)?data.emprunts:[], amortissements:Array.isArray(data.amortissements)?data.amortissements:[], associesGerants:Array.isArray(data.associesGerants)?data.associesGerants:[], bilanManual:data.bilanManual||{values:{},associates:[]}};
}
export function computeBilanSnapshot(store,{start='0000-01-01',end='9999-12-31',annee=1,now=new Date()}={}) {
 const d=normalizeImportedBackup({data:store}),j=d.journal,within=x=>inPeriod(x?.date,start,end);
 const docs=(j.documents||[]).filter(within), tickets=(j.tickets||[]).filter(within), invoices=(j.factures||[]).filter(within), receipts=(j.encaissementsClients||[]).filter(within), settlements=(j.vatSettlements||[]).filter(within);
 const sales=d.ventesRecettes.filter(within).reduce((s,v)=>s+venteHT(v,d.recettes),0)+docs.filter(x=>x.type==='facture'&&!x.journalTicketId).reduce((s,x)=>s+(x.lines||[]).reduce((z,l)=>z+n(l.prixHT)*n(l.quantite),0),0);
 const costSales=d.ventesRecettes.filter(within).reduce((s,v)=>s+venteCout(v,d.recettes),0)+d.mouvementsStock.filter(m=>within(m)&&['Vente —','Bon de livraison'].some(p=>String(m.motif||'').startsWith(p))).reduce((s,m)=>s+n(d.ingredients.find(i=>i.id===m.ingredientId)?.prixUnitaireHT)*n(m.quantite),0);
 const inventory=d.ingredients.reduce((s,i)=>{const qty=n(i.stockInitial)+d.mouvementsStock.filter(m=>m.ingredientId===i.id&&String(m.date||'')<=end).reduce((q,m)=>q+(m.typeOp==='Entrée'?1:-1)*n(m.quantite),0);return s+Math.max(0,qty)*n(i.prixUnitaireHT);},0);
 const assets=d.amortissements.filter(a=>!a.dateMiseService||String(a.dateMiseService)<=end);
 const asOf=now instanceof Date?now:new Date(now);
 const depreciation=assets.reduce((sum,a)=>{const service=new Date(`${String(a.dateMiseService||start).slice(0,10)}T00:00:00`);if(!Number.isFinite(service.getTime())||service>=asOf)return sum;const months=Math.max(0,Math.min(Number(a.dureeMois)||0,(asOf.getFullYear()-service.getFullYear())*12+asOf.getMonth()-service.getMonth()));return sum+n(a.coutTotal)*months/Math.max(1,Number(a.dureeMois)||1);},0);
 const elapsedMonths=e=>{if(!e.dateDebut)return 0;let cursor=new Date(`${e.dateDebut}T00:00:00`),finish=new Date(`${end}T00:00:00`);if(!Number.isFinite(cursor.getTime())||cursor>finish)return 0;const asof=now instanceof Date?now:new Date(now);return Math.max(0,Math.min(Number(e.dureeMois)+Number(e.differeMois), (asof.getFullYear()-cursor.getFullYear())*12+asof.getMonth()-cursor.getMonth()));};
 const loanLines=e=>tableauEmprunt(n(e.montant),n(e.tauxAnnuel),Number(e.dureeMois),Number(e.differeMois));
 const loans=d.emprunts.filter(e=>String(e.dateDebut||'')<=end).map(e=>({nom:e.nom,solde:soldeApresMois(loanLines(e),elapsedMonths(e))}));
 const interests=d.emprunts.filter(e=>String(e.dateDebut||'')<=end).reduce((sum,e)=>{const lines=loanLines(e),begin=Math.max(0,(Number(start.slice(0,4))-Number(String(e.dateDebut||'').slice(0,4)))*12),finish=Math.min(lines.length,elapsedMonths(e));return sum+lines.slice(begin,finish).reduce((x,l)=>x+l.interets,0);},0);
 const vat=calculerTVA({invoices,tickets,documents:docs,settlements});
 const purchaseAndSales=calculerFluxBilan({invoices,tickets,documents:docs,receipts,settlements});
 const cash= purchaseAndSales.cashMovement + d.emprunts.filter(e=>within(e)).reduce((s,e)=>{const remain=soldeApresMois(loanLines(e),elapsedMonths(e));const tied=assets.find(a=>a.empruntLieId===e.id);return s+n(e.montant)-Math.max(0,n(e.montant)-remain)-(tied?n(tied.coutTotal):0);},0);
 const grossAssets=assets.reduce((s,a)=>s+n(a.coutTotal),0),capital=d.associesGerants.reduce((s,a)=>s+n(a.apportCapital),0);
 const projection=(()=>{try{return JSON.parse(globalThis.localStorage?.getItem('projection-store')||'null')?.state?.businessPlanParams||{};}catch{return {};}})();
 const monthsCount=Math.max(0,(Date.parse(`${end}T00:00:00Z`)-Date.parse(`${start}T00:00:00Z`))/86400000+1)/(365.2425/12);
 const ticketsCount=(d.ventesRecettes||[]).filter(v=>within(v)).reduce((sum,v)=>sum+n(v.quantite),0);
 const variableCosts=(projection.fraisVariablesDetail||[]).filter(x=>x.actif!==false).reduce((sum,x)=>{const val=Math.max(0,n(x.valeur)),fixed=Math.max(0,n(x.forfait)),q=Math.max(0,n(x.quantite));switch(x.mode){case'pct_ca':return sum+sales*val/100;case'par_ticket':return sum+ticketsCount*val;case'par_couvert':return sum+Math.max(0,n(projection.couverts||0))*val;case'usage':return sum+q*val;case'forfait_variable':return sum+fixed*monthsCount+sales*val/100;case'forfait':return sum+(fixed||val)*monthsCount;default:return sum;}},0)+sales*n(projection.fraisVariablesPctCA)/100+ticketsCount*n(projection.fraisVariablesParTicket);
 const canonical=computeCanonicalResult(d,{start,end,variableCosts,now});
 const result=canonical.result;
 const bal=calculerPostesBilan({documents:docs,encaissements:receipts,invoices,loans,cash,stock:inventory,fixedAssets:Math.max(0,grossAssets-depreciation),capital,result,associates:d.bilanManual.associates||[]});
 bal.actif.push({key:'vatCredit',name:'Crédit de TVA',amount:Math.round(vat.vatCredit*100)/100});bal.passif.push({key:'vatPayable',name:'TVA à payer',amount:Math.round(vat.vatPayable*100)/100});
 const opening=d.exercices.find(x=>x.dateDebut===start&&x.openingBalances);if(opening){for(const row of [...bal.actif,...bal.passif])if(opening.openingBalances[row.key]!==undefined)row.amount=n(opening.openingBalances[row.key]);}
 const manual=d.bilanManual.values||{};for(const side of [bal.actif,bal.passif])for(const row of side)if(manual[row.key]!==undefined)row.amount=n(manual[row.key]);
 bal.totalActif=Math.round(bal.actif.reduce((s,x)=>s+x.amount,0)*100)/100;bal.totalPassif=Math.round(bal.passif.reduce((s,x)=>s+x.amount,0)*100)/100;bal.ecart=Math.round((bal.totalActif-bal.totalPassif)*100)/100;bal.equilibre=Math.abs(bal.ecart)<0.01;
 return {...bal, breakdown:{...canonical, sales, costSales, depreciation, interests, result, stock:inventory, grossAssets, receivables:bal.actif.find(x=>x.key==='receivables')?.amount||0, cash:bal.actif.find(x=>x.key==='cash')?.amount||0, overdraft:bal.passif.find(x=>x.key==='overdraft')?.amount||0,vatCollected:vat.vatCollected,vatDeductible:vat.vatDeductible,vatCredit:vat.vatCredit, vatPayable:vat.vatPayable,loanBalance:loans.reduce((s,x)=>s+x.solde,0),loanCashEffect:cash-purchaseAndSales.cashMovement}};
}
