import { coutVariableTotal } from "@/core/utils/fraisVariables.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  calcMensualite,
  dotationAnnuelleParAnnee,
  totalInteretsAnnuel,
  totalDotationsParAnnee,
} from "@/core/utils/finance";
import {
  useAmortissements,
  useAssociesGerants,
  useEmprunts,
  useFraisFixes,
  useRecettes,
  useSalaries,
  useVentesRecettes,
} from "@/hooks/useQueries";
import type { Recette, VenteRecette } from "@/hooks/useQueries";
import { fmtEur, fmtPct, prixHT } from "@/utils/format";
import {
  Calculator,
  ChevronDown,
  ChevronRight,
  FileText,
  Layers,
  TrendingUp,
} from "lucide-react";
import { useMemo, useState } from "react";
import CAFTab from "./CAF";
import { useQuery } from "@tanstack/react-query";
import { readJournal } from "@/backend";
import { venteHT } from "@/modules/restaurant/journalMath";
import { useProjectionStore } from "@/core/store/projectionStore";
import { BilanReel } from "./BilanComptable";
import { readExercices, readStore } from "@/backend";
import { computeCanonicalResult } from "@/modules/restaurant/canonicalResult.mjs";

// ── Types ─────────────────────────────────────────────────────────────────────

type TabId = "resultat" | "bilan" | "caf";

interface PLRow {
  libelle: string;
  montant: number;
  pctCA?: number;
  isHighlight?: "primary" | "green" | "red" | "section";
  sous?: PLRow[];
  indent?: number;
}

interface BilanLigne {
  libelle: string;
  montant: number;
  sous?: BilanLigne[];
  isTotalGroup?: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function pct(val: number, ca: number): number {
  return ca > 0 ? (val / ca) * 100 : 0;
}

// ── P&L Row ───────────────────────────────────────────────────────────────────

function PLTableRow({ row, ca }: { row: PLRow; ca: number }) {
  const [open, setOpen] = useState(false);
  const hasSub = (row.sous?.length ?? 0) > 0;
  const indent = row.indent ?? 0;

  const highlightClass =
    row.isHighlight === "primary"
      ? "bg-primary/10 font-bold border-t border-b border-primary/20"
      : row.isHighlight === "green"
        ? "bg-green-500/10 font-bold border-t border-b border-green-500/20"
        : row.isHighlight === "red"
          ? "bg-destructive/10 font-bold border-t border-b border-destructive/20"
          : row.isHighlight === "section"
            ? "bg-muted/50 font-semibold text-muted-foreground text-xs uppercase tracking-wider"
            : "";

  const amtColor =
    row.isHighlight === "green"
      ? row.montant >= 0
        ? "text-green-400"
        : "text-destructive"
      : row.montant < 0
        ? "text-destructive"
        : "";

  const barWidth =
    ca > 0 ? Math.min(100, Math.abs((row.montant / ca) * 100)) : 0;
  const barColor = row.montant >= 0 ? "bg-primary/60" : "bg-destructive/60";

  return (
    <>
      <TableRow
        className={`${highlightClass} ${hasSub ? "cursor-pointer hover:bg-muted/30" : ""} transition-colors`}
        onClick={() => hasSub && setOpen((v) => !v)}
        onKeyDown={(event) => { if (hasSub && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setOpen((v) => !v); } }}
        tabIndex={hasSub ? 0 : undefined}
        aria-expanded={hasSub ? open : undefined}
        aria-label={hasSub ? `${row.libelle}, ${open ? "réduire" : "développer"} le détail` : undefined}
      >
        <TableCell style={{ paddingLeft: `${0.75 + indent * 1.25}rem` }}>
          <span className="flex items-center gap-1.5">
            {hasSub &&
              (open ? (
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              ))}
            <span>{row.libelle}</span>
          </span>
        </TableCell>
        <TableCell className="w-32">
          {row.pctCA !== undefined && ca > 0 && (
            <div className="flex items-center gap-1.5">
              <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${barColor} transition-all`}
                  style={{ width: `${barWidth}%` }}
                />
              </div>
              <span className="text-xs text-muted-foreground w-10 text-right">
                {row.pctCA.toFixed(1)}%
              </span>
            </div>
          )}
        </TableCell>
        <TableCell className={`text-right font-mono text-sm ${amtColor}`}>
          {fmtEur(row.montant)}
        </TableCell>
      </TableRow>
      {hasSub &&
        open &&
        row.sous?.map((s) => <PLTableRow key={s.libelle} row={s} ca={ca} />)}
    </>
  );
}

// ── Compte de Résultat ────────────────────────────────────────────────────────

function CompteResultat() {
  const { businessPlanParams, params: projectionParams } = useProjectionStore();
  const { data: ventes = [], isLoading: lv } = useVentesRecettes();
  const { data: recettes = [], isLoading: lr } = useRecettes();
  const { data: fraisFixes = [], isLoading: lff } = useFraisFixes();
  const { data: salaries = [], isLoading: ls } = useSalaries();
  const { data: amortissements = [] } = useAmortissements();
  const { data: emprunts = [] } = useEmprunts();
  const { data: associes = [] } = useAssociesGerants();
  const { data: journal = { factures: [] } } = useQuery({ queryKey: ["journal"], queryFn: async () => readJournal() });

  const [periode, setPeriode] = useState<"annuel" | string>("annuel");
  const [exerciseId,setExerciseId]=useState("");
  const [exerciseData,setExerciseData]=useState(()=>readExercices());
  const isLoading = lv || lr || lff || ls;

  const recetteMap = useMemo(
    () => new Map<string, Recette>(recettes.map((r) => [r.id, r])),
    [recettes],
  );

  // Months available in ventes
  const moisDispos = useMemo(() => {
    const set = new Set<string>();
    for (const v of ventes) {
      const d = new Date(v.date);
      if (!Number.isNaN(d.getTime())) {
        set.add(
          `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
        );
      }
    }
    for (const e of ((journal as any).encaissementsClients || [])) { const d = new Date(e.date); if (!Number.isNaN(d.getTime())) set.add(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`); }
    return [...set].sort().reverse();
  }, [ventes, journal]);

  // Filter ventes by period
  const ventesFiltrees = useMemo<VenteRecette[]>(() => {
    if (periode === "annuel") return ventes;
    return ventes.filter((v) => {
      const d = new Date(v.date);
      if (Number.isNaN(d.getTime())) return false;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return key === periode;
    });
  }, [ventes, periode]);

  // CA HT par catégorie
  const caParCategorie = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of ventesFiltrees) {
      const r = recetteMap.get(v.recetteId);
      if (!r) continue;
      const ht = venteHT(v, recettes);
      map.set(r.categorie, (map.get(r.categorie) ?? 0) + ht);
    }
    const linkedDocs = new Set(((journal as any).documents || []).filter((d:any)=>d.journalTicketId).map((d:any)=>d.id));
    const paiements = ((journal as any).encaissementsClients || []).filter((e:any) => !linkedDocs.has(e.factureId) && (periode === "annuel" || String(e.date || "").startsWith(periode)));
    const caFactures = paiements.reduce((sum:number,e:any) => sum + (Number(e.ht)||0),0);
    if (caFactures) map.set("Factures clients", (map.get("Factures clients") ?? 0) + caFactures);
    return map;
  }, [ventesFiltrees, recetteMap, journal, periode]);

  const totalCA = useMemo(
    () => [...caParCategorie.values()].reduce((s, v) => s + v, 0),
    [caParCategorie],
  );

  const coeff = periode === "annuel" ? 1 : 1 / 12;

  // Charges
  const coutMatieres = useMemo(() => {
    let total = 0;
    for (const v of ventesFiltrees) {
      const r = recetteMap.get(v.recetteId);
      if (!r) continue;
      total += (Number.isFinite(Number((v as any).coutMatiereHT)) ? Number((v as any).coutMatiereHT) : r.consommablesHT) * v.quantite;
    }
    return total;
  }, [ventesFiltrees, recetteMap]);

  const achatsFactures = (journal.factures || []).filter((f:any) => (periode === "annuel" || f.date?.startsWith(periode))).reduce((sum:number,f:any) => sum + (f.lines || []).filter((l:any) => !l.ingredientId).reduce((lineSum:number,l:any) => lineSum + (Number(l.quantite)||0) * (Number(l.prixUnitaireHT)||0),0),0);
  const margeBrute = totalCA - coutMatieres - achatsFactures;
  const totalFF =
    fraisFixes.reduce((s, l) => s + l.montantMensuelAvecRemu, 0) * 12 * coeff;
  const fraisVariables = coutVariableTotal(businessPlanParams.fraisVariablesDetail, { pctCA:businessPlanParams.fraisVariablesPctCA, parTicket:businessPlanParams.fraisVariablesParTicket }, { ca:totalCA, tickets:projectionParams.ticketMoyen>0?totalCA/projectionParams.ticketMoyen:0, couverts:Math.max(0,Number(projectionParams.couvertsDejeunner||0)+Number(projectionParams.couvertsDiner||0))*(6*52/12) });
  const totalSalaires =
    salaries.reduce((s, sal) => s + sal.salaireAnnuelBrut, 0) * coeff;
  const totalRemu =
    associes.reduce((s, a) => s + a.remunerationAnnuelle, 0) * coeff;
  const totalAmort = totalDotationsParAnnee(amortissements, 1) * coeff;
  const interetsEmprunts = totalInteretsAnnuel(emprunts,0) * coeff;

  const ebe = margeBrute - totalFF - fraisVariables - totalSalaires - totalRemu;
  const selectedExercise=exerciseData.exercices.find(x=>x.id===exerciseId)||exerciseData.exercices.find(x=>x.id===exerciseData.currentId)||exerciseData.exercices[0];
  const store=readStore();
  const start=selectedExercise?.dateDebut||"0000-01-01", end=selectedExercise?.dateFin||"9999-12-31";
  const inExercise=(date:string)=>date>=start&&date<=end;
  const selectedSales=ventes.filter(v=>inExercise(v.date));
  const monthsCount=Math.max(0,(Date.parse(`${end}T00:00:00Z`)-Date.parse(`${start}T00:00:00Z`))/86400000+1)/(365.2425/12);
  const ticketsCount=selectedSales.reduce((sum,v)=>sum+Number(v.quantite||0),0);
  const variableCosts=coutVariableTotal(businessPlanParams.fraisVariablesDetail,{pctCA:businessPlanParams.fraisVariablesPctCA,parTicket:businessPlanParams.fraisVariablesParTicket},{ca:selectedSales.reduce((sum,v)=>sum+venteHT(v,recettes),0),tickets:ticketsCount,couverts:Math.max(0,Number(projectionParams.couvertsDejeunner||0)+Number(projectionParams.couvertsDiner||0))*(6*52/12)});
  const canonical=computeCanonicalResult(store,{start,end,variableCosts});
  const monthly=periode==="annuel"?null:periode;
  const resultNet=monthly?computeCanonicalResult(store,{start:`${monthly}-01`,end:new Date(Number(monthly.slice(0,4)),Number(monthly.slice(5,7)),0).toISOString().slice(0,10),variableCosts:variableCosts/12}).result:canonical.result;
  const displayFactor=monthly?1/12:1;

  const rows: PLRow[] = [
    {
      libelle: "PRODUITS D'EXPLOITATION",
      montant: totalCA,
      isHighlight: "section",
    },
    {
      libelle: "Chiffre d'Affaires HT",
      montant: totalCA,
      pctCA: 100,
      indent: 1,
      sous: [...caParCategorie.entries()].map(([cat, montant]) => ({
        libelle: `↳ Ventes – ${cat}`,
        montant,
        pctCA: pct(montant, totalCA),
        indent: 2,
      })),
    },
    {
      libelle: "CHARGES D'EXPLOITATION",
      montant:
        coutMatieres +
        totalFF +
        fraisVariables +
        totalSalaires +
        totalRemu +
        totalAmort +
        interetsEmprunts,
      isHighlight: "section",
    },
    {
      libelle: "Achats consommés (coût matières)",
      montant: coutMatieres,
      pctCA: pct(coutMatieres, totalCA),
      indent: 1,
    },
    {
      libelle: "Achats enregistrés par factures (HT)",
      montant: achatsFactures,
      pctCA: pct(achatsFactures, totalCA),
      indent: 1,
    },
    {
      libelle: "MARGE BRUTE",
      montant: margeBrute,
      pctCA: pct(margeBrute, totalCA),
      isHighlight: "primary",
    },
    {
      libelle: "Frais de personnel (salaires bruts)",
      montant: totalSalaires,
      pctCA: pct(totalSalaires, totalCA),
      indent: 1,
    },
    {
      libelle: "Rémunérations gérants / associés",
      montant: totalRemu,
      pctCA: pct(totalRemu, totalCA),
      indent: 1,
    },
    {
      libelle: "Frais fixes (loyer, énergie, etc.)",
      montant: totalFF,
      pctCA: pct(totalFF, totalCA),
      indent: 1,
    },
    {
      libelle: "Frais variables (% du CA et par ticket)",
      montant: fraisVariables,
      pctCA: pct(fraisVariables, totalCA),
      indent: 1,
    },
    {
      libelle: "EBE — Excédent Brut d'Exploitation",
      montant: ebe,
      pctCA: pct(ebe, totalCA),
      isHighlight: "primary",
    },
    {
      libelle: "Dotations aux amortissements",
      montant: totalAmort,
      pctCA: pct(totalAmort, totalCA),
      indent: 1,
    },
    {
      libelle: "Intérêts sur emprunts",
      montant: interetsEmprunts,
      pctCA: pct(interetsEmprunts, totalCA),
      indent: 1,
    },
    {
      libelle: "RÉSULTAT NET",
      montant: resultNet,
      pctCA: pct(resultNet, totalCA),
      isHighlight: resultNet >= 0 ? "green" : "red",
    },
  ];

  if (isLoading) {
    return (
      <div className="space-y-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">CA HT</p>
            <p className="text-xl font-bold text-primary">{fmtEur(totalCA)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Marge Brute</p>
            <p className="text-xl font-bold">{fmtEur(margeBrute)}</p>
            <p className="text-xs text-muted-foreground">
              {fmtPct(pct(margeBrute, totalCA))}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">EBE</p>
            <p className="text-xl font-bold">{fmtEur(ebe)}</p>
            <p className="text-xs text-muted-foreground">
              {fmtPct(pct(ebe, totalCA))}
            </p>
          </CardContent>
        </Card>
        <Card
          className={`${
            resultNet >= 0
              ? "border-green-500/30 bg-green-500/5"
              : "border-destructive/30 bg-destructive/5"
          }`}
        >
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground mb-1">Résultat Net</p>
            <p
              className={`text-xl font-bold ${resultNet >= 0 ? "text-green-400" : "text-destructive"}`}
            >
              {fmtEur(resultNet)}
            </p>
            <p className="text-xs text-muted-foreground">
              {fmtPct(pct(resultNet, totalCA))}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="rounded-lg border bg-muted/20 p-3 text-sm" aria-label="Sources et corrections du compte de résultat">
        <p className="font-medium">Source et correction</p>
        <p className="text-xs text-muted-foreground">Période : {selectedExercise?.nom || "exercice disponible"} ({start} – {end}) · Source : ventes et pièces enregistrées, complétées par les charges et hypothèses disponibles. Les données calculées à partir de paramètres sont des estimations ; ouvrir une ligne pour son détail.</p>
        <div className="mt-2 flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={()=>{window.location.hash="/journal";}}>Corriger ventes, achats et encaissements — Journal</Button><Button type="button" size="sm" variant="outline" onClick={()=>{window.location.hash="/facturation";}}>Factures clients & devis</Button><Button type="button" size="sm" variant="outline" onClick={()=>{window.location.hash="/frais-fixes";}}>Corriger frais fixes</Button><Button type="button" size="sm" variant="outline" onClick={()=>{window.location.hash="/stock";}}>Vérifier le stock</Button></div>
      </div>

      {/* Period selector + source badge */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Select value={selectedExercise?.id||""} onValueChange={v=>{setExerciseId(v);setPeriode("annuel");}}><SelectTrigger className="w-56 h-8 text-sm"><SelectValue placeholder="Exercice"/></SelectTrigger><SelectContent>{exerciseData.exercices.map(x=><SelectItem key={x.id} value={x.id}>{x.nom} · {x.dateDebut} – {x.dateFin}</SelectItem>)}</SelectContent></Select>
          <Select value={periode} onValueChange={setPeriode}>
            <SelectTrigger
              className="w-44 h-8 text-sm"
              data-ocid="comptabilite.resultat.periode_select"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="annuel">Annuel · exercice</SelectItem>{Array.from({length:12},(_,i)=>{const d=new Date(Number(start.slice(0,4)),Number(start.slice(5,7))-1+i,1);return d<=new Date(`${end}T00:00:00`)?`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`:"";}).filter(Boolean).map(m=><SelectItem key={m} value={m}>{new Date(Number(m.slice(0,4)),Number(m.slice(5,7))-1).toLocaleString("fr-FR",{month:"long",year:"numeric"})}</SelectItem>)}
              {moisDispos.map((m) => {
                const [yr, mo] = m.split("-");
                const label = new Date(
                  Number(yr),
                  Number(mo) - 1,
                ).toLocaleString("fr-FR", {
                  month: "long",
                  year: "numeric",
                });
                return (
                  <SelectItem key={m} value={m}>
                    {label.charAt(0).toUpperCase() + label.slice(1)}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
        <Badge variant="outline" className="text-xs gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-green-400 inline-block" />
          Source : Ventes réelles
        </Badge>
      </div>

      {/* P&L Table */}
      <Card className="overflow-hidden">
        <CardHeader className="pb-2 bg-muted/20">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <FileText className="h-4 w-4" />
            Compte de Résultat
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Libellé</TableHead>
                <TableHead className="w-32">% du CA</TableHead>
                <TableHead className="text-right">Montant</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <PLTableRow key={row.libelle} row={row} ca={totalCA} />
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {ventes.length === 0 && (
        <p className="text-xs text-muted-foreground rounded-md border bg-muted/40 px-4 py-3">
          💡 Enregistrez des ventes dans « Ventes du Jour » pour alimenter le
          compte de résultat.
        </p>
      )}
    </div>
  );
}

// ── Bilan ─────────────────────────────────────────────────────────────────────

function BilanRow({
  ligne,
  depth = 0,
  expanded,
  onToggle,
}: {
  ligne: BilanLigne;
  depth?: number;
  expanded: Set<string>;
  onToggle: (k: string) => void;
}) {
  const hasSub = (ligne.sous?.length ?? 0) > 0;
  const isOpen = expanded.has(ligne.libelle);

  return (
    <>
      <TableRow
        className={`${
          ligne.isTotalGroup
            ? "bg-muted/40 font-bold border-t-2"
            : depth === 0
              ? "bg-muted/10"
              : ""
        } ${hasSub ? "cursor-pointer hover:bg-muted/20" : ""} transition-colors`}
        onClick={() => hasSub && onToggle(ligne.libelle)}
      >
        <TableCell style={{ paddingLeft: `${0.75 + depth * 1.25}rem` }}>
          <span className="flex items-center gap-1.5">
            {hasSub &&
              (isOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              ))}
            {ligne.libelle}
          </span>
        </TableCell>
        <TableCell
          className={`text-right font-mono text-sm ${
            ligne.isTotalGroup
              ? "font-bold text-primary"
              : ligne.montant < 0
                ? "text-destructive"
                : ""
          }`}
        >
          {ligne.montant !== 0 ? fmtEur(ligne.montant) : "—"}
        </TableCell>
      </TableRow>
      {hasSub &&
        isOpen &&
        ligne.sous?.map((s) => (
          <BilanRow
            key={s.libelle}
            ligne={s}
            depth={depth + 1}
            expanded={expanded}
            onToggle={onToggle}
          />
        ))}
    </>
  );
}

function Bilan() {
  return <div className="rounded-xl border bg-muted/20 p-5 space-y-3"><h3 className="font-semibold">Bilan comptable</h3><p className="text-sm text-muted-foreground">Consultez le bilan réel et prévisionnel, sa période, ses sources et les liens de correction dans l’écran dédié. Cela évite de maintenir deux vues du même état.</p><Button type="button" variant="outline" onClick={()=>{window.location.hash="/bilan-comptable";}}>Ouvrir le bilan comptable complet</Button></div>;
}

// ── Main ──────────────────────────────────────────────────────────────────────

const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
  {
    id: "resultat",
    label: "Compte de Résultat",
    icon: <FileText className="h-4 w-4" />,
  },
  { id: "bilan", label: "Bilan", icon: <Layers className="h-4 w-4" /> },
  {
    id: "caf",
    label: "Capacité d'Autofinancement",
    icon: <TrendingUp className="h-4 w-4" />,
  },
];

export default function Comptabilite() {
  const [tab, setTab] = useState<TabId>("resultat");

  return (
    <div className="space-y-6" data-ocid="comptabilite.page">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center">
          <Calculator className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h2 className="text-xl font-display font-bold text-foreground">
            Comptabilité
          </h2>
          <p className="text-sm text-muted-foreground">
            Compte de résultat et capacité d’autofinancement. Les périodes et sources sont indiquées dans les états ; le bilan complet est accessible ci-dessous.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div
        className="flex gap-1 bg-muted/40 p-1 rounded-lg w-fit flex-wrap"
        data-ocid="comptabilite.tab"
      >
        {TABS.map((t) => (
          <Button
            key={t.id}
            type="button"
            variant={tab === t.id ? "default" : "ghost"}
            size="sm"
            className="gap-2"
            onClick={() => setTab(t.id)}
            data-ocid={`comptabilite.${t.id}.tab`}
          >
            {t.icon}
            {t.label}
          </Button>
        ))}
      </div>

      <Separator />

      {tab === "resultat" && <CompteResultat />}
      {tab === "bilan" && <Bilan />}
      {tab === "caf" && <CAFTab />}
    </div>
  );
}
