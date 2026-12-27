import { venteHT, venteCout } from './journalMath.ts';
import { tableauEmprunt } from '../../core/utils/loanCalculations.js';
import { inPeriod } from './exerciceMath.mjs';
const n=x=>Number(x)||0;
const monthIndex=d=>Number(String(d||'').slice(0,4))*12+Number(String(d||'').slice(5,7))-1;
export function computeCanonicalResult(store,{start='0000-01-01',end='9999-12-31',variableCosts=0,now=new Date()}={}){
 const sales=(store.ventesRecettes||[]).filter(v=>inPeriod(v.date,start,end)).reduce((s,v)=>s+venteHT(v,store.recettes||[]),0);
 const docs=store.journal?.documents||[];
 const salesDocs=docs.filter(d=>d.type==='facture'&&!d.journalTicketId&&inPeriod(d.date,start,end));
 const salesTotal=sales+salesDocs.reduce((s,d)=>s+(d.lines||[]).reduce((a,l)=>a+n(l.prixHT)*n(l.quantite),0),0);
 const stockSales=(store.mouvementsStock||[]).filter(m=>inPeriod(m.date,start,end)&&['Vente —','Bon de livraison'].some(p=>String(m.motif||'').startsWith(p))).reduce((s,m)=>s+n(store.ingredients?.find(i=>i.id===m.ingredientId)?.prixUnitaireHT)*n(m.quantite),0);
 const costSales=(store.ventesRecettes||[]).filter(v=>inPeriod(v.date,start,end)).reduce((s,v)=>s+venteCout(v,store.recettes||[]),0)+stockSales;
 const purchases=(store.journal?.factures||[]).filter(f=>inPeriod(f.date,start,end)).reduce((s,f)=>s+(f.lines||[]).filter(l=>!l.ingredientId).reduce((a,l)=>a+n(l.quantite)*n(l.prixUnitaireHT),0),0);
 const days=Math.max(0,(Date.parse(`${end}T00:00:00Z`)-Date.parse(`${start}T00:00:00Z`))/86400000+1), yearRatio=days/365.2425, months=days/(365.2425/12);
 const fixed=(store.fraisFixes||[]).reduce((s,x)=>s+n(x.montantMensuelAvecRemu),0)*months;
 const salaries=(store.salaries||[]).reduce((s,x)=>s+n(x.salaireAnnuelBrut),0)*yearRatio;
 const associates=(store.associesGerants||[]).reduce((s,x)=>s+n(x.remunerationAnnuelle),0)*yearRatio;
 const depreciation=(store.amortissements||[]).reduce((s,a)=>{const duration=Math.max(0,n(a.dureeMois));if(!duration||!n(a.coutTotal))return s;const service=String(a.dateMiseService||start).slice(0,10);const first=Math.max(monthIndex(start),monthIndex(service));const last=Math.min(monthIndex(end),monthIndex(service)+duration-1);return s+(last>=first?n(a.coutTotal)*(last-first+1)/duration:0);},0);
 const interests=(store.emprunts||[]).reduce((sum,e)=>{const lines=tableauEmprunt(n(e.montant),n(e.tauxAnnuel),Number(e.dureeMois),Number(e.differeMois));const offset=monthIndex(start)-monthIndex(e.dateDebut||start), count=Math.ceil(months);return sum+lines.slice(Math.max(0,offset),Math.max(0,offset)+count).reduce((x,l)=>x+n(l.interets),0);},0);
 const result=salesTotal-costSales-purchases-fixed-n(variableCosts)-salaries-associates-depreciation-interests;
 return {sales:salesTotal,costSales,purchases,fixed,variableCosts:n(variableCosts),salaries,associates,depreciation,interests,result};
}
