/**
 * SimulateurCarte.tsx — Laboratoire : Performance × Marges côte à côte
 * Absorbe l'ancien Marges.tsx (Finance) — une seule source de vérité.
 */
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { categoryForRecipe, categoryOptions } from "@/modules/restaurant/simulateurCategories.mjs";
import {
  type CategoryStat,
  useStatsSimulateur,
} from "@/hooks/useStatsSimulateur";
import type { StatRecette } from "@/hooks/useStatsSimulateur";
import { fmtEur, fmtPct } from "@/utils/format";
import {
  BarChart3,
  FlaskConical,
  Star,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { readJournal } from "@/backend";
import { useCategoriesRecettes, useCuisineParametres, useIngredients, useRecettes, useUpdateRecette } from "@/hooks/useQueries";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

// ─── Types ────────────────────────────────────────────────────────────────────
type FilterPerf = "all" | "excellent" | "bon" | "moyen" | "faible";
type FilterMarge = "all" | "faible" | "moyen" | "eleve";
type SortField =
  | "nom"
  | "categorie"
  | "margePercent"
  | "foodCostPercent"
  | "prixVenteTTC"
  | "nbVentes"
  | "caTotal";
type SortDir = "asc" | "desc";

// ─── Performance helpers ───────────────────────────────────────────────────
const PERF_FILTERS: { id: FilterPerf; label: string }[] = [
  { id: "all", label: "Tous" },
  { id: "excellent", label: "Excellent" },
  { id: "bon", label: "Bon" },
  { id: "moyen", label: "Moyen" },
  { id: "faible", label: "Faible" },
];

function perfColor(perf: StatRecette["categoriePerf"]) {
  switch (perf) {
    case "excellent":
      return "bg-green-500/10 text-green-600 border-green-500/20";
    case "bon":
      return "bg-blue-500/10 text-blue-600 border-blue-500/20";
    case "moyen":
      return "bg-amber-500/10 text-amber-600 border-amber-500/20";
    case "faible":
      return "bg-red-500/10 text-red-600 border-red-500/20";
  }
}

function perfLabel(perf: StatRecette["categoriePerf"]) {
  switch (perf) {
    case "excellent":
      return "Excellent";
    case "bon":
      return "Bon";
    case "moyen":
      return "Moyen";
    case "faible":
      return "Faible";
  }
}

// ─── Marge helpers ─────────────────────────────────────────────────────────
const MARGE_FILTERS: { id: FilterMarge; label: string; hint: string }[] = [
  { id: "all", label: "Tous", hint: "" },
  { id: "faible", label: "Faible", hint: "< 60 %" },
  { id: "moyen", label: "Moyen", hint: "60–70 %" },
  { id: "eleve", label: "Élevé", hint: "> 70 %" },
];

function getMargeLevel(pct: number): "faible" | "moyen" | "eleve" {
  if (pct < 60) return "faible";
  if (pct < 70) return "moyen";
  return "eleve";
}

function margeLevelColor(lvl: "faible" | "moyen" | "eleve") {
  switch (lvl) {
    case "faible":
      return "bg-red-500/10 text-red-600 border-red-500/20";
    case "moyen":
      return "bg-amber-500/10 text-amber-600 border-amber-500/20";
    case "eleve":
      return "bg-green-500/10 text-green-600 border-green-500/20";
  }
}

function margeLevelLabel(lvl: "faible" | "moyen" | "eleve") {
  switch (lvl) {
    case "faible":
      return "Faible";
    case "moyen":
      return "Moyen";
    case "eleve":
      return "Élevé";
  }
}

// ─── Shared FilterBar ─────────────────────────────────────────────────────
function FilterBar<T extends string>({
  filters,
  active,
  onChange,
  prefix,
}: {
  filters: { id: T; label: string }[];
  active: T;
  onChange: (v: T) => void;
  prefix: string;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {filters.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => onChange(f.id)}
          className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
            active === f.id
              ? "bg-primary text-primary-foreground border-primary"
              : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/40"
          }`}
          data-ocid={`${prefix}.${f.id}.toggle`}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

// ─── SortIcon ─────────────────────────────────────────────────────────────
function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <span className="opacity-30 ml-1">↕</span>;
  return <span className="ml-1">{dir === "asc" ? "↑" : "↓"}</span>;
}

// ─── Loading skeleton ─────────────────────────────────────────────────────
function PanelSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="h-5 w-40 bg-muted animate-pulse rounded" />
      </CardHeader>
      <CardContent className="space-y-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </CardContent>
    </Card>
  );
}

// ─── Menu engineering & prix simulés ──────────────────────────────────────────
type EngineeringSort = "nom" | "categorie" | "prixHT" | "prixTTC" | "cout" | "foodCost" | "conseil" | "marge" | "inflation" | "avant" | "ventes";
function PanelPerformance({ stats }: { stats: StatRecette[] }) {
  const {data: recipes=[]}=useRecettes();
  const {data: ingredients=[]}=useIngredients();
  const {data: journal={historiquePrix:[]}}=useQuery({queryKey:["journal"],queryFn:async()=>readJournal()});
  const {data: cuisine={seuilFoodCost:35,foodCostCible:30,periodeInflationJours:90}}=useCuisineParametres();
  const {data: managedCategories=[]}=useCategoriesRecettes();
  const updateRecipe=useUpdateRecette();
  const [search,setSearch]=useState("");
  const [category,setCategory]=useState("Toutes");
  const [status,setStatus]=useState<"all"|"alerte"|"ok">("all");
  const [sortField,setSortField]=useState<EngineeringSort>("nom");
  const [sortDir,setSortDir]=useState<SortDir>("asc");
  const [prices,setPrices]=useState<Record<string,string>>({});
  const ingredientMap=useMemo(()=>new Map(ingredients.map(i=>[i.id,i])),[ingredients]);
  const categories=categoryOptions(stats, managedCategories);
  useEffect(()=>{if(category!=="Toutes"&&!categories.includes(category))setCategory("Toutes");},[category,categories.join("\u0000")]);
  const historyCost=(r:StatRecette["recette"], stack:string[]=[]):number=>{
    if(stack.includes(r.id))return 0;
    const cutoff=new Date(); cutoff.setDate(cutoff.getDate()-(Number(cuisine.periodeInflationJours)||90)); const from=cutoff.toISOString().slice(0,10);
    return (r.ingredients||[]).reduce((sum,line)=>{
      const qty=Number(line.quantite)||0;
      if(line.recetteId){const child=recipes.find(x=>x.id===line.recetteId);return sum+(child?qty*historyCost(child,[...stack,r.id]):0);}
      const ing=ingredientMap.get(line.ingredientId);if(!ing)return sum;
      const unit=String(line.unite||"").toLowerCase(), base=String(ing.unite||"").toLowerCase();
      const factor=unit===base?1:(base==="kg"&&unit==="g")||((base==="l"||base==="litre")&&unit==="ml")?0.001:(base==="l"||base==="litre")&&unit==="cl"?0.01:1;
      const hist=(journal.historiquePrix||[]).filter((x:any)=>x.ingredientId===ing.id&&String(x.date).slice(0,10)<=from).sort((a:any,b:any)=>String(a.date).localeCompare(String(b.date)));
      return sum+qty*factor*Number(hist.at(-1)?.prixHT??ing.prixUnitaireHT??0);
    },0);
  };
  const records=stats.map(s=>{
    const suggested=Number(cuisine.foodCostCible)>0?s.coutHT/(Number(cuisine.foodCostCible)/100):0;
    const old=historyCost(s.recette);
    const sim=prices[s.recette.id]===undefined?Number(s.recette.prixVenteTTC):Number(String(prices[s.recette.id]).replace(",","."));
    const simHT=sim/(1+s.recette.tauxTVA/100);
    return {...s,suggested,old,inflation:old>0?(s.coutHT-old)/old*100:null,sim,simHT,simFood:simHT>0?s.coutHT/simHT*100:0,simMargin:simHT>0?(simHT-s.coutHT)/simHT*100:0,alerte:s.foodCostPercent>Number(cuisine.seuilFoodCost)};
  });
  // Kasavana–Smith: popularité = au moins 70 % de la moyenne des ventes par plat dans sa catégorie;
  // contribution = marge brute en euros, comparée à la moyenne de la catégorie.
  const engineering=new Map<string,string>();
  for(const cat of categories){const group=records.filter(x=>categoryForRecipe(x.recette, managedCategories)===cat);const withSales=group.filter(x=>x.nbVentes>0);if(!withSales.length)continue;const meanSales=withSales.reduce((a,x)=>a+x.nbVentes,0)/group.length;const meanCM=group.reduce((a,x)=>a+(x.prixHTCalc-x.coutHT),0)/Math.max(1,group.length);for(const x of group){const popular=x.nbVentes>=meanSales*.7, profitable=(x.prixHTCalc-x.coutHT)>=meanCM;engineering.set(x.recette.id,popular?(profitable?"Star":"Plowhorse"):(profitable?"Puzzle":"Dog"));}}
  const filtered=records.filter(x=>(!search||`${x.recette.nom} ${x.recette.categorie}`.toLocaleLowerCase("fr").includes(search.toLocaleLowerCase("fr")))&&(category==="Toutes"||categoryForRecipe(x.recette, managedCategories)===category)&&(status==="all"||(status==="alerte"?x.alerte:!x.alerte)));
  const val=(x:typeof records[number],field:EngineeringSort):string|number=>({nom:x.recette.nom,categorie:categoryForRecipe(x.recette, managedCategories),prixHT:x.prixHTCalc,prixTTC:x.recette.prixVenteTTC,cout:x.coutHT,foodCost:x.foodCostPercent,conseil:x.suggested,marge:x.prixHTCalc-x.coutHT,inflation:x.inflation??-Infinity,avant:x.old,ventes:x.nbVentes}[field]);
  const rows=[...filtered].sort((a,b)=>{const av=val(a,sortField),bv=val(b,sortField);const cmp=av<bv?-1:av>bv?1:0;return sortDir==="asc"?cmp:-cmp;});
  const validFC=records.filter(x=>x.prixHTCalc>0); const fcAvg=validFC.length?validFC.reduce((a,x)=>a+x.foodCostPercent,0)/validFC.length:0;
  const alertCount=records.filter(x=>x.alerte).length;
  const marginAvg=records.length?records.reduce((a,x)=>a+x.margePercent,0)/records.length:0;
  function sort(field:EngineeringSort){if(field===sortField)setSortDir(d=>d==="asc"?"desc":"asc");else{setSortField(field);setSortDir("asc");}}
  const head=(field:EngineeringSort,label:string,align="right")=><th className={`sticky top-0 z-20 cursor-pointer whitespace-nowrap bg-stone-100 px-3 py-2.5 text-${align} text-[11px] font-semibold uppercase tracking-wide text-stone-600`} onClick={()=>sort(field)}>{label}{sortField===field?(sortDir==="asc"?" ↑":" ↓"):" ↕"}</th>;
  return <Card className="overflow-hidden border-stone-200" data-ocid="simulateur.perf.panel">
    <CardHeader className="space-y-3 border-b border-stone-200 bg-stone-50/70 pb-4">
      <div className="flex flex-wrap items-center gap-3"><div className="rounded-md bg-emerald-900 p-2 text-emerald-50"><TrendingUp className="h-4 w-4"/></div><div><CardTitle className="text-base">Ingénierie de carte</CardTitle><p className="text-xs text-muted-foreground">Rentabilité, inflation et prix de vente — simulation sans enregistrement automatique</p></div><Badge variant="secondary" className="ml-auto">{rows.length}/{stats.length} plats</Badge></div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-md border bg-white px-3 py-2"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">Food cost moyen</p><strong className={fcAvg>Number(cuisine.seuilFoodCost)?"text-rose-700":"text-emerald-800"}>{fmtPct(fcAvg)}</strong><span className="ml-2 text-[10px] text-muted-foreground">seuil {cuisine.seuilFoodCost}%</span></div>
        <div className="rounded-md border bg-white px-3 py-2"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">Plats en alerte</p><strong className={alertCount?"text-rose-700":"text-emerald-800"}>{alertCount} / {records.length}</strong></div>
        <div className="rounded-md border bg-white px-3 py-2"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">Marge moyenne</p><strong className={marginAvg>=60?"text-emerald-800":marginAvg>=40?"text-amber-700":"text-rose-700"}>{fmtPct(marginAvg)}</strong></div>
      </div>
      <div className="flex flex-wrap gap-2"><Input aria-label="Rechercher une recette" placeholder="Rechercher un plat ou une catégorie…" value={search} onChange={e=>setSearch(e.target.value)} className="h-9 min-w-[220px] flex-1"/><select className="h-9 rounded-md border bg-white px-3 text-sm" aria-label="Filtrer par catégorie" value={category} onChange={e=>setCategory(e.target.value)}><option value="Toutes">Toutes catégories</option>{categories.map(c=><option key={c}>{c}</option>)}</select><select className="h-9 rounded-md border bg-white px-3 text-sm" aria-label="Filtrer par alerte food cost" value={status} onChange={e=>setStatus(e.target.value as typeof status)}><option value="all">Tous statuts</option><option value="alerte">Food cost en alerte</option><option value="ok">Sous le seuil</option></select></div>
      <p className="text-[11px] text-muted-foreground">Stars / Plowhorses / Puzzles / Dogs affichés uniquement quand il existe des ventes. Popularité : ≥70 % des ventes moyennes par plat de la catégorie; contribution : marge brute € relative à la moyenne de catégorie.</p>
    </CardHeader>
    <CardContent className="p-0"><div className="max-h-[68vh] overflow-auto"><table className="w-full min-w-[1450px] border-collapse text-xs"><thead><tr>{head("nom","Plat","left")}{head("categorie","Catégorie","left")}{head("prixHT","Prix HT")}{head("prixTTC","Prix TTC")}{head("cout","Coût matière")}{head("foodCost","Food cost %")}{head("conseil","Conseillé HT")}{head("marge","Marge brute")}{head("inflation","Inflation %")}{head("avant","Coût antérieur")}{head("ventes","Ventes") }<th className="sticky top-0 z-20 bg-stone-100 px-3 py-2 text-left text-[11px] uppercase tracking-wide text-stone-600">Menu engineering</th><th className="sticky top-0 z-20 bg-stone-100 px-3 py-2 text-left text-[11px] uppercase tracking-wide text-stone-600">Simulation TTC</th></tr></thead><tbody>
      {rows.map((x,i)=>{const quadrant=engineering.get(x.recette.id);const fcClass=x.foodCostPercent>Number(cuisine.seuilFoodCost)?"bg-rose-100 text-rose-800":"bg-emerald-50 text-emerald-800";return <tr key={x.recette.id} className="border-t hover:bg-amber-50/50" data-ocid={`simulateur.perf.item.${i+1}`}><td className="max-w-56 px-3 py-2 font-semibold text-stone-900">{x.recette.nom}</td><td className="px-3 py-2 text-stone-600">{categoryForRecipe(x.recette, managedCategories)}</td><td className="px-3 py-2 text-right tabular-nums">{fmtEur(x.prixHTCalc)}</td><td className="px-3 py-2 text-right tabular-nums">{fmtEur(x.recette.prixVenteTTC)}</td><td className="px-3 py-2 text-right tabular-nums">{fmtEur(x.coutHT)}</td><td className="px-3 py-2 text-right"><span className={`rounded px-1.5 py-1 font-semibold ${fcClass}`}>{fmtPct(x.foodCostPercent)}</span></td><td className="px-3 py-2 text-right tabular-nums">{fmtEur(x.suggested)}</td><td className="px-3 py-2 text-right tabular-nums font-medium">{fmtEur(x.prixHTCalc-x.coutHT)}</td><td className={`px-3 py-2 text-right tabular-nums ${x.inflation!==null&&x.inflation>0?"text-amber-700":"text-stone-600"}`}>{x.inflation===null?"—":`${x.inflation>0?"+":""}${x.inflation.toFixed(1)} %`}</td><td className="px-3 py-2 text-right tabular-nums">{fmtEur(x.old)}</td><td className="px-3 py-2 text-right tabular-nums">{x.nbVentes||"—"}</td><td className="px-3 py-2">{quadrant?<Badge variant="outline" className={quadrant==="Star"?"border-emerald-300 bg-emerald-50 text-emerald-800":quadrant==="Plowhorse"?"border-sky-300 bg-sky-50 text-sky-800":quadrant==="Puzzle"?"border-amber-300 bg-amber-50 text-amber-800":"border-rose-300 bg-rose-50 text-rose-800"}>{quadrant}</Badge>:<span className="text-muted-foreground">Données de ventes insuffisantes</span>}</td><td className="min-w-56 px-3 py-2"><div className="flex items-center gap-1"><Input type="number" step="0.01" min="0" aria-label={`Nouveau prix TTC ${x.recette.nom}`} className="h-8 w-24 text-right" value={prices[x.recette.id]??String(x.recette.prixVenteTTC)} onChange={e=>setPrices(old=>({...old,[x.recette.id]:e.target.value}))}/><span className="text-[10px] text-muted-foreground">FC {fmtPct(x.simFood)} · MB {fmtEur(x.simHT-x.coutHT)}</span><Button size="sm" variant="outline" className="h-8 px-2" disabled={updateRecipe.isPending||!Number.isFinite(x.sim)||x.sim<0||x.sim===x.recette.prixVenteTTC} onClick={async()=>{try{await updateRecipe.mutateAsync({...x.recette,prixVenteTTC:x.sim});setPrices(old=>({...old,[x.recette.id]:String(x.sim)}));toast.success(`Prix appliqué à ${x.recette.nom}`);}catch(e){toast.error(`Application impossible : ${e instanceof Error?e.message:String(e)}`)}}}>Appliquer</Button></div></td></tr>})}
      {!rows.length&&<tr><td colSpan={13} className="py-12 text-center text-muted-foreground">Aucun plat pour ces filtres.</td></tr>}
      </tbody></table></div></CardContent>
    </Card>;
}

// ─── Marges Panel ─────────────────────────────────────────────────────────
function PanelMarges({ stats }: { stats: StatRecette[] }) {
  const [filter, setFilter] = useState<FilterMarge>("all");
  const [search, setSearch] = useState("");

  const rows = useMemo(() => {
    let list = [...stats];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((s) => s.recette.nom.toLowerCase().includes(q));
    }
    if (filter !== "all") {
      list = list.filter((s) => getMargeLevel(s.margePercent) === filter);
    }
    return list.sort((a, b) => a.margePercent - b.margePercent);
  }, [stats, filter, search]);

  const countFaible = stats.filter(
    (s) => getMargeLevel(s.margePercent) === "faible",
  ).length;
  const countMoyen = stats.filter(
    (s) => getMargeLevel(s.margePercent) === "moyen",
  ).length;
  const countEleve = stats.filter(
    (s) => getMargeLevel(s.margePercent) === "eleve",
  ).length;

  return (
    <Card className="flex flex-col" data-ocid="simulateur.marges.panel">
      <CardHeader className="pb-3 border-b">
        <div className="flex items-center gap-2 mb-3">
          <div className="p-1.5 rounded-md bg-accent/60">
            <TrendingDown className="h-4 w-4 text-foreground" />
          </div>
          <CardTitle className="text-sm font-semibold">
            Analyse des Marges
          </CardTitle>
          <Badge variant="secondary" className="text-xs ml-auto">
            {rows.length}/{stats.length}
          </Badge>
        </div>
        <div className="relative mb-2">
          <Input
            placeholder="Rechercher…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 text-xs pl-3"
            data-ocid="simulateur.marges.search_input"
          />
        </div>
        <FilterBar
          filters={MARGE_FILTERS}
          active={filter}
          onChange={setFilter}
          prefix="simulateur.marges"
        />
      </CardHeader>

      <CardContent className="p-0 flex-1 overflow-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead>Plat</TableHead>
              <TableHead className="text-right">Marge Brute %</TableHead>
              <TableHead className="text-right">Food Cost %</TableHead>
              <TableHead className="text-right">Marge €</TableHead>
              <TableHead className="text-center">Niveau</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-center text-muted-foreground py-10"
                  data-ocid="simulateur.marges.empty_state"
                >
                  <p className="text-xs">Aucun résultat</p>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((s, idx) => {
                const lvl = getMargeLevel(s.margePercent);
                const margeEur = s.prixHTCalc - s.coutHT;
                return (
                  <TableRow
                    key={s.recette.id}
                    data-ocid={`simulateur.marges.item.${idx + 1}`}
                  >
                    <TableCell className="font-medium text-sm min-w-0">
                      <div
                        className="truncate max-w-[140px]"
                        title={s.recette.nom}
                      >
                        {s.recette.nom}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <span
                        className={`text-xs font-semibold ${
                          lvl === "eleve"
                            ? "text-green-600"
                            : lvl === "moyen"
                              ? "text-amber-600"
                              : "text-red-600"
                        }`}
                      >
                        {fmtPct(s.margePercent)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground">
                      {fmtPct(s.foodCostPercent)}
                    </TableCell>
                    <TableCell
                      className={`text-right text-xs font-semibold ${
                        margeEur >= 0 ? "text-primary" : "text-destructive"
                      }`}
                    >
                      {fmtEur(margeEur)}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge
                        variant="outline"
                        className={`text-xs ${margeLevelColor(lvl)}`}
                      >
                        {margeLevelLabel(lvl)}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </CardContent>

      {/* Répartition summary */}
      <div className="border-t bg-muted/20 px-4 py-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span className="text-red-600 font-medium">Faible: {countFaible}</span>
        <span className="text-amber-600 font-medium">Moyen: {countMoyen}</span>
        <span className="text-green-600 font-medium">Élevé: {countEleve}</span>
        <span className="text-muted-foreground ml-auto">
          seuils: &lt;60% / 60–70% / &gt;70%
        </span>
      </div>
    </Card>
  );
}

// ─── Category Analysis Panel ──────────────────────────────────────────────
function margeColor(avgMarge: number): string {
  if (avgMarge > 60) return "text-green-600";
  if (avgMarge >= 40) return "text-amber-600";
  return "text-red-600";
}

function margeBadgeClass(avgMarge: number): string {
  if (avgMarge > 60)
    return "bg-green-500/10 text-green-600 border-green-500/20";
  if (avgMarge >= 40)
    return "bg-amber-500/10 text-amber-600 border-amber-500/20";
  return "bg-red-500/10 text-red-600 border-red-500/20";
}

function PanelCategories({ categoryStats }: { categoryStats: CategoryStat[] }) {
  const total = categoryStats.reduce((s, c) => s + c.count, 0);

  return (
    <Card data-ocid="simulateur.categories.panel">
      <CardHeader className="pb-3 border-b">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-md bg-secondary/60">
            <BarChart3 className="h-4 w-4 text-foreground" />
          </div>
          <CardTitle className="text-sm font-semibold">
            Analyse par catégories
          </CardTitle>
          <Badge variant="secondary" className="text-xs ml-auto">
            {total} recette{total !== 1 ? "s" : ""}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead>Catégorie</TableHead>
              <TableHead className="text-right">Nb recettes</TableHead>
              <TableHead className="text-right">Food Cost moy. %</TableHead>
              <TableHead className="text-right">Marge moy. %</TableHead>
              <TableHead className="text-center">Niveau</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categoryStats.map((cs, idx) => (
              <TableRow
                key={cs.category}
                data-ocid={`simulateur.categories.item.${idx + 1}`}
              >
                <TableCell className="font-medium text-sm">
                  {cs.category}
                </TableCell>
                <TableCell className="text-right text-xs">
                  {cs.count > 0 ? (
                    <span className="font-semibold">{cs.count}</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right text-xs text-muted-foreground">
                  {cs.count > 0 ? fmtPct(cs.avgFoodCost) : <span>—</span>}
                </TableCell>
                <TableCell className="text-right">
                  {cs.count > 0 ? (
                    <span
                      className={`text-xs font-semibold ${margeColor(cs.avgMarge)}`}
                    >
                      {fmtPct(cs.avgMarge)}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-center">
                  {cs.count > 0 ? (
                    <Badge
                      variant="outline"
                      className={`text-xs ${margeBadgeClass(cs.avgMarge)}`}
                    >
                      {cs.avgMarge > 60
                        ? "Élevé"
                        : cs.avgMarge >= 40
                          ? "Moyen"
                          : "Faible"}
                    </Badge>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      0 recette
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>

      <div className="border-t bg-muted/20 px-4 py-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="text-red-600 font-medium">Rouge &lt;40 %</span>
        <span className="text-amber-600 font-medium">Jaune 40–60 %</span>
        <span className="text-green-600 font-medium">Vert &gt;60 %</span>
        <span className="ml-auto">{categoryStats.length} catégories</span>
      </div>
    </Card>
  );
}

// ─── Main export ───────────────────────────────────────────────────────────
export default function SimulateurCarte() {
  const {
    stats,
    totalRecettes,
    margeMoyenne,
    meilleurePlat,
    platAOptimiser,
    categoryStats,
    isLoading,
  } = useStatsSimulateur();

  if (isLoading) {
    return (
      <div className="space-y-4" data-ocid="simulateur.page">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <FlaskConical className="h-5 w-5 text-primary" />
          </div>
          <div className="h-5 w-44 bg-muted animate-pulse rounded" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <PanelSkeleton />
          <PanelSkeleton />
        </div>
      </div>
    );
  }

  if (totalRecettes === 0) {
    return (
      <div className="space-y-4" data-ocid="simulateur.page">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <FlaskConical className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Simulateur Carte</h2>
            <p className="text-sm text-muted-foreground">
              Analyse de rentabilité par plat
            </p>
          </div>
        </div>
        <Card>
          <CardContent className="py-16">
            <div
              className="flex flex-col items-center justify-center text-center"
              data-ocid="simulateur.empty_state"
            >
              <FlaskConical className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium">Aucune recette disponible</p>
              <p className="text-xs text-muted-foreground mt-1">
                Ajoutez des recettes dans l&apos;onglet Recettes pour commencer
                l&apos;analyse
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-ocid="simulateur.page">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <FlaskConical className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Laboratoire Carte</h2>
            <p className="text-sm text-muted-foreground">
              Performance & marges — {totalRecettes} plat
              {totalRecettes > 1 ? "s" : ""} analysé
              {totalRecettes > 1 ? "s" : ""}
            </p>
          </div>
        </div>
        {/* KPI pills */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-muted/60 text-xs">
            <span className="text-muted-foreground">Marge moy.</span>
            <strong
              className={
                margeMoyenne >= 60
                  ? "text-green-600"
                  : margeMoyenne >= 40
                    ? "text-amber-600"
                    : "text-red-600"
              }
            >
              {fmtPct(margeMoyenne)}
            </strong>
          </div>
          {meilleurePlat && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-green-500/10 text-xs text-green-700">
              <Star className="h-3 w-3" />
              <span className="truncate max-w-[100px]">
                {meilleurePlat.recette.nom}
              </span>
              <strong>{fmtPct(meilleurePlat.margePercent)}</strong>
            </div>
          )}
          {platAOptimiser && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500/10 text-xs text-red-700">
              <TrendingDown className="h-3 w-3" />
              <span className="truncate max-w-[100px]">
                {platAOptimiser.recette.nom}
              </span>
              <strong>{fmtPct(platAOptimiser.margePercent)}</strong>
            </div>
          )}
        </div>
      </div>

      {/* Two-column panels */}
      <div className="grid grid-cols-1 gap-4 items-start">
        <PanelPerformance stats={stats} />
        <PanelMarges stats={stats} />
      </div>

      {/* Category analysis — full width */}
      <PanelCategories categoryStats={categoryStats} />
    </div>
  );
}
