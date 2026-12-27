export function monthPeriod(year, month) { const y=Number(year), m=Number(month); if(!Number.isInteger(y)||!Number.isInteger(m)||m<1||m>12)return null; const start=`${y}-${String(m).padStart(2,'0')}-01`; const end=new Date(y,m,0).getDate(); return {start,end:`${y}-${String(m).padStart(2,'0')}-${String(end).padStart(2,'0')}`}; }
export function customPeriod(start,end) { if(!start||!end||start>end)return null; return {start,end}; }

const roundCents = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const lineTotal = (lines = [], priceKey = "prixHT") => roundCents(lines.reduce((sum, line) => {
  const ht = (Number(line[priceKey]) || 0) * (Number(line.quantite) || 0);
  return sum + ht * (1 + (Number(line.tva) || 0) / 100);
}, 0));

/** Calcul comptable simplifié (TTC) depuis factures, règlements et montants saisis. */
export function calculerPostesBilan({ documents = [], encaissements = [], invoices = [], loans = [], manual = {}, associates = [], cash = 0, stock = 0, fixedAssets = 0, capital = 0, result = 0, taxSocial = 0 } = {}) {
  const payments = new Map();
  for (const payment of encaissements) payments.set(payment.factureId, (payments.get(payment.factureId) || 0) + (Number(payment.ttc) || 0));
  const receivables = documents.filter(d => d.type === "facture").reduce((sum, doc) => sum + Math.max(0, lineTotal(doc.lines) - (doc.statut === "Payé" ? lineTotal(doc.lines) : (payments.get(doc.id) || 0))), 0);
  const unpaidInvoices = invoices.filter(f => !["Payée", "Payé", "Réglée", "Réglé"].includes(f.statut));
  const supplierBalances = unpaidInvoices.reduce((balances, f) => {
    for (const line of (f.lines || [])) {
      const amount = lineTotal([line], "prixUnitaireHT");
      if (line.fixedAssetId) balances.fixed += amount;
      else balances.operating += amount;
    }
    return balances;
  }, { operating: 0, fixed: 0 });
  const associateTotal = associates.reduce((sum, a) => sum + (Number(a.solde) || 0), 0);
  const values = { fixedAssets, stock, receivables, cash, equity: Number(capital || 0) + Number(result || 0), financialDebt: loans.reduce((sum, l) => sum + (Number(l.solde) || 0), 0), supplierDebt: supplierBalances.operating, fixedSupplierDebt: supplierBalances.fixed, overdraft: Math.max(0, -Number(cash || 0)), taxSocial, associateAccounts: associateTotal, ...manual };
  if (manual.cash !== undefined && manual.overdraft === undefined) values.overdraft = Math.max(0, -Number(manual.cash || 0));
  const actif = [
    { key: "fixedAssets", name: "Immobilisations", accounts: [{ code: "20", label: "Immobilisations incorporelles" }, { code: "21", label: "Immobilisations corporelles" }, { code: "28", label: "Amortissements et dépréciations" }], amount: roundCents(values.fixedAssets), help: "Biens durables achetés pour l’activité, diminués de leur amortissement." },
    { key: "stock", name: "Stocks", accounts: [{ code: "31", label: "Matières premières et approvisionnements" }, { code: "37", label: "Stocks de marchandises" }], amount: roundCents(values.stock), help: "Produits et matières présents dans l’entreprise à la date du bilan." },
    { key: "receivables", name: "Créances", accounts: [{ code: "411", label: "Clients" }], amount: roundCents(values.receivables), help: "Factures clients restant à encaisser après déduction des règlements." },
    { key: "cash", name: "Trésorerie", accounts: [{ code: "512", label: "Banque" }, { code: "53", label: "Caisse" }], amount: roundCents(Math.max(0, Number(values.cash) || 0)), help: "Argent disponible en banque et en caisse; un solde négatif est présenté en découvert au passif." },
  ];
  const passif = [
    { key: "equity", name: "Capitaux propres", accounts: [{ code: "101", label: "Capital" }, { code: "120", label: "Résultat de l’exercice" }], amount: roundCents(values.equity), help: "Apports au capital et résultat renseigné pour l’exercice." },
    { key: "financialDebt", name: "Dettes financières", accounts: [{ code: "164", label: "Emprunts auprès des établissements de crédit" }], amount: roundCents(values.financialDebt), help: "Capital restant dû sur les emprunts enregistrés." },
    { key: "overdraft", name: "Découverts bancaires", accounts: [{ code: "519", label: "Concours bancaires courants" }], amount: roundCents(values.overdraft), help: "Part négative de la trésorerie, reclassée au passif en découvert bancaire." },
    { key: "supplierDebt", name: "Dettes fournisseurs", accounts: [{ code: "401", label: "Fournisseurs" }], amount: roundCents(values.supplierDebt), help: "Factures d’exploitation non réglées." },
    { key: "fixedSupplierDebt", name: "Fournisseurs d’immobilisations", accounts: [{ code: "404", label: "Fournisseurs d’immobilisations" }], amount: roundCents(values.fixedSupplierDebt), help: "Factures non réglées dont les lignes sont liées à une immobilisation." },
    { key: "taxSocial", name: "Dettes fiscales et sociales", accounts: [{ code: "43", label: "Organismes sociaux" }, { code: "44", label: "État et collectivités publiques" }], amount: roundCents(values.taxSocial), help: "Sommes dues aux organismes sociaux et à l’administration." },
    { key: "associateAccounts", name: "Comptes courants d’associés", accounts: [{ code: "455", label: "Associés — comptes courants" }], amount: roundCents(values.associateAccounts), help: "Avances faites à l’entreprise par ses associés, distinctes du capital." },
  ];
  const totalActif = actif.reduce((s, x) => s + x.amount, 0), totalPassif = passif.reduce((s, x) => s + x.amount, 0);
  return { actif, passif, totalActif, totalPassif, ecart: Math.round((totalActif-totalPassif)*100)/100, equilibre: Math.abs(totalActif-totalPassif)<0.01 };
}

export function balanceSummary({documents=[],invoices=[],cash=0,stock=0,loans=0,fixedAssets=0,capital=0,result=0,associateAccounts=0,taxSocial=0,manual={}}={}) {
 const openReceivables=documents.filter(d=>d.type==='facture'&&d.statut!=='Payé').reduce((s,d)=>s+(d.lines||[]).reduce((n,l)=>n+Math.round(((Number(l.prixHT)||0)*(Number(l.quantite)||0)*(1+(Number(l.tva)||0)/100)+Number.EPSILON)*100)/100,0),0);
 const unpaidSuppliers=invoices.filter(i=>i.statut==='À payer'||i.statut==='A payer').reduce((s,i)=>s+(i.lines||[]).reduce((n,l)=>n+(Number(l.quantite)||0)*(Number(l.prixUnitaireHT)||0)*(1+(Number(l.tva)||0)/100),0),0);
 const actif=[['Immobilisations nettes',fixedAssets],['Stocks',stock],['Créances clients',openReceivables],['Trésorerie',cash]].map(([name,auto])=>({name,amount:Number(manual[name]??auto)||0}));
 const passif=[['Capital et résultat',Number(capital||0)+Number(result||0)],['Comptes courants d’associés',associateAccounts],['Emprunts et dettes financières',loans],['Dettes fournisseurs',unpaidSuppliers],['Dettes fiscales et sociales',taxSocial]].map(([name,auto])=>({name,amount:Number(manual[name]??auto)||0}));
 const totalA=actif.reduce((s,x)=>s+x.amount,0),totalP=passif.reduce((s,x)=>s+x.amount,0); return {actif,passif,totalA,totalP,ecart:Math.round((totalA-totalP)*100)/100,equilibre:Math.abs(totalA-totalP)<0.01};
}
