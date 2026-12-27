import { wouldCreateRecipeCycle } from "./recipeMath.mjs";
import { addRecipeLine, makeRecipeLines, moveRecipeLine, removeRecipeLine, stripRecipeLineKeys, updateRecipeLine } from "./recipeLineState.mjs";
/**
 * Recettes.tsx — Gestion CRUD des recettes avec composition et calcul de marge
 */
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MEASUREMENT_UNITS, RECIPE_CATEGORIES } from "@/core/constants";
import { readJournal } from "@/backend";
import { useQuery } from "@tanstack/react-query";
import { recipeCost } from "./recipeMath.mjs";
import { findRecipeParents } from "./recipeUsage.mjs";
import { EU_ALLERGENS, propagatedAllergens } from "./kitchenProduction.mjs";
import { SearchableSelect } from "@/core/ui/SearchableSelect";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  useCreateRecette,
  useDeleteRecette,
  useIngredients,
  useRecettes,
  useUpdateRecette,
} from "@/hooks/useQueries";
import type { Recette, RecetteIngredient } from "@/hooks/useQueries";
import { useCategoriesRecettes, useManageKitchenCategories, useCuisineParametres, useSaveCuisineParametres } from "@/hooks/useQueries";
import {
  coutMatiereHT,
  fmtEur,
  fmtPct,
  margeBrute,
  prixHT,
} from "@/utils/format";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ArrowDown,
  ArrowUp,
  Pencil,
  Plus,
  PlusCircle,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

// Categories are now centralized in @/core/constants
const CATEGORIES = [...RECIPE_CATEGORIES];

const TVA_OPTS: { label: string; value: number }[] = [
  { label: "5,5 % — Alimentation / Vente à emporter", value: 5.5 },
  { label: "10 % — Restauration / Soft", value: 10 },
  { label: "20 % — Alcools", value: 20 },
];

const SKELETON_ROWS = [0, 1, 2, 3];
const SKELETON_COLS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

type SortField = "nom" | "categorie" | "tauxTVA" | "prixVenteTTC" | "marge";
type SortDir = "asc" | "desc";

type FormState = Omit<Recette, "id" | "ingredients"> & {
  ingredients: Array<RecetteIngredient & { _key: string }>;
  prixStr: string;
  consommablesStr: string;
  estSousRecette: boolean;
  rendementPct: number;
  instructions: string;
};

const emptyForm = (category: string = RECIPE_CATEGORIES[0]): FormState => ({
  nom: "",
  categorie: category,
  categorieTVA: TVA_OPTS[1].label,
  tauxTVA: 10,
  ingredients: [],
  consommablesHT: 0,
  prixVenteTTC: 0,
  prixStr: "",
  consommablesStr: "",
  estSousRecette: false,
  rendementPct: 100,
  instructions: "",
});

function margeColor(marge: number) {
  if (marge >= 65) return "text-green-500";
  if (marge >= 50) return "text-amber-500";
  return "text-red-500";
}

function margeBadge(marge: number) {
  if (marge >= 65) return "bg-green-500/10 text-green-600 border-green-500/20";
  if (marge >= 50) return "bg-amber-500/10 text-amber-600 border-amber-500/20";
  return "bg-red-500/10 text-red-600 border-red-500/20";
}

export default function Recettes() {
  const { data: recettes = [], isLoading } = useRecettes();
  const { data: ingredients = [] } = useIngredients();
  const {data: journal={historiquePrix:[]}} = useQuery({queryKey:["journal"],queryFn:async()=>readJournal()});
  const createMut = useCreateRecette();
  const updateMut = useUpdateRecette();
  const deleteMut = useDeleteRecette();
  const {data: savedCategories=[]} = useCategoriesRecettes();
  const categories = savedCategories.length ? savedCategories : [...new Set([...RECIPE_CATEGORIES,...recettes.map(r=>r.categorie).filter(Boolean)])];
  const manageCategories = useManageKitchenCategories();
  const {data: cuisineParams={seuilFoodCost:35,foodCostCible:30,periodeInflationJours:90}} = useCuisineParametres();
  const saveCuisineParams = useSaveCuisineParametres();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Recette | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [usageDialogId, setUsageDialogId] = useState<string | null>(null);
  const [usedInFilter, setUsedInFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState<string>("Toutes");
  const [sortField, setSortField] = useState<SortField>("nom");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [fcMin, setFcMin] = useState<string>("");
  const [fcMax, setFcMax] = useState<string>("");
  const [page, setPage] = useState(1);
  const [foodCostAlert, setFoodCostAlert] = useState(35);
  const [targetFoodCost, setTargetFoodCost] = useState(30);
  const [periodDays, setPeriodDays] = useState(90);
  useEffect(()=>{setFoodCostAlert(cuisineParams.seuilFoodCost);setTargetFoodCost(cuisineParams.foodCostCible);setPeriodDays(cuisineParams.periodeInflationJours)},[cuisineParams]);
  // Per-row ingredient search state — keyed by line index
  const [pickerSearches, setPickerSearches] = useState<Record<string, string>>({});
  const [openPickerKey, setOpenPickerKey] = useState<string | null>(null);
  const quantityRefs = useRef(new Map<string, HTMLInputElement>());
  const addFocusRef = useRef<string | null>(null);
  const PAGE_SIZE = 25;


  const ingredientsMap = useMemo(() => {
    const m = new Map<string, (typeof ingredients)[0]>();
    for (const ing of ingredients) m.set(ing.id, ing);
    return m;
  }, [ingredients]);
  const usageByRecipe = useMemo(() => new Map(
    recettes.map((recipe) => [recipe.id, findRecipeParents(recipe.id, recettes)] as const),
  ), [recettes]);

  function openAdd() {
    setEditing(null);
    setForm(emptyForm(categories[0] || RECIPE_CATEGORIES[0]));
    setPickerSearches({});
    setOpenPickerKey(null);
    setOpen(true);
  }

  function openEdit(r: Recette) {
    setEditing(r);
    const matchedTva = TVA_OPTS.find((t) => t.value === r.tauxTVA);
    setForm({
      nom: r.nom,
      categorie: r.categorie,
      categorieTVA: matchedTva?.label ?? r.categorieTVA,
      tauxTVA: r.tauxTVA,
      ingredients: makeRecipeLines(r.ingredients),
      consommablesHT: r.consommablesHT,
      prixVenteTTC: r.prixVenteTTC,
      prixStr: r.prixVenteTTC === 0 ? "" : String(r.prixVenteTTC),
      consommablesStr: r.consommablesHT === 0 ? "" : String(r.consommablesHT),
      estSousRecette: r.estSousRecette ?? false,
      rendementPct: r.rendementPct ?? 100,
      instructions: r.instructions ?? "",
    });
    setPickerSearches({});
    setOpenPickerKey(null);
    setOpen(true);
  }

  function setTVA(label: string) {
    const opt = TVA_OPTS.find((t) => t.label === label);
    setForm((f) => ({
      ...f,
      categorieTVA: label,
      tauxTVA: opt?.value ?? f.tauxTVA,
    }));
  }

  function addCompositionItem(item: { ingredientId?: string; recetteId?: string; unite: string }) {
    const existing = form.ingredients.find((line) => item.ingredientId
      ? !line.recetteId && line.ingredientId === item.ingredientId
      : line.recetteId === item.recetteId);
    const key = existing?._key ?? `recipe-line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    addFocusRef.current = existing ? null : key;
    setForm((f) => {
      const found = f.ingredients.find((line) => item.ingredientId
        ? !line.recetteId && line.ingredientId === item.ingredientId
        : line.recetteId === item.recetteId);
      if (found) {
        return { ...f, ingredients: updateRecipeLine(f.ingredients, found._key, { quantite: (Number(found.quantite) || 0) + 1 }) };
      }
      return { ...f, ingredients: addRecipeLine(f.ingredients, { ...item, quantite: 1, ingredientId: item.ingredientId ?? "" }, key) };
    });
    setOpenPickerKey(null);
    setPickerSearches((prev) => ({ ...prev, add: "" }));
    if (existing) toast.info("Ligne déjà présente : quantité augmentée de 1.");
    else toast.success("Élément ajouté à la composition.");
  }

  useEffect(() => {
    if (!addFocusRef.current) return;
    const key = addFocusRef.current;
    addFocusRef.current = null;
    requestAnimationFrame(() => quantityRefs.current.get(key)?.focus());
  }, [form.ingredients]);

  function updateLine(key: string, patch: Partial<RecetteIngredient>) {
    setForm((f) => ({ ...f, ingredients: updateRecipeLine(f.ingredients, key, patch) }));
  }

  function removeLine(key: string) {
    setForm((f) => ({ ...f, ingredients: removeRecipeLine(f.ingredients, key) }));
    if (openPickerKey === key) setOpenPickerKey(null);
  }

  function moveLine(key: string, delta: number) {
    setForm((f) => ({ ...f, ingredients: moveRecipeLine(f.ingredients, key, delta) }));
  }

  function toggleSort(field: SortField) {
    if (sortField === field) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortField(field);
      setSortDir("asc");
    }
    setPage(1);
  }

  function handleSearch(val: string) {
    setSearch(val);
    setPage(1);
  }

  async function manageRecipeCategory(action:"create"|"rename"|"delete"|"move",category:string) {
    try {const label=action==="delete"||action==="move"?"":window.prompt(action==="create"?"Nom de la catégorie":`Renommer « ${category} »`,category);if(action!=="delete"&&action!=="move"&&label===null)return;let reassignTo="";if(action==="delete"){reassignTo=window.prompt(`Réaffecter les recettes vers : ${categories.filter(x=>x!==category).join(", ")}`,categories.find(x=>x!==category)||"")||"";if(!reassignTo)return;}await manageCategories.mutateAsync({kind:"recette",action,payload:{from:category,label,reassignTo,defaults:RECIPE_CATEGORIES}});toast.success(action==="create"?"Catégorie créée.":action==="rename"?"Catégorie renommée; recettes actualisées.":action==="delete"?"Catégorie supprimée; recettes réaffectées.":"Ordre modifié.");}
    catch(e){toast.error(e instanceof Error?e.message:"Modification impossible");}
  }
  function handleCatChange(val: string) {
    setFilterCat(val);
    setPage(1);
  }

  function recipeInflation(r: Recette) { const days=Number(periodDays)||90; const cutoff=new Date();cutoff.setDate(cutoff.getDate()-days);const from=cutoff.toISOString().slice(0,10);let before=0,now=0;for(const line of r.ingredients||[]){if(line.recetteId){const child=recettes.find(x=>x.id===line.recetteId);if(child){const v=recipeInflation(child);before+=v.before*(Number(line.quantite)||0);now+=v.now*(Number(line.quantite)||0);}continue;}const ing=ingredientsMap.get(line.ingredientId);if(!ing)continue;const hist=(journal.historiquePrix||[]).filter((x:any)=>x.ingredientId===ing.id).sort((a:any,b:any)=>String(a.date).localeCompare(String(b.date)));const old=[...hist].reverse().find((x:any)=>String(x.date).slice(0,10)<=from);const base=Number(old?.prixHT??ing.prixUnitaireHT)||0;before+=(Number(line.quantite)||0)*base;now+=(Number(line.quantite)||0)*(Number(ing.prixUnitaireHT)||0);}return {before,now,variation:before?((now-before)/before)*100:null}; }
  const coutCalc = useMemo(
    () => coutMatiereHT(form, ingredientsMap, recettes),
    [form, ingredientsMap],
  );
  const prixTTC = Number.parseFloat(form.prixStr) || 0;
  const prHT = useMemo(
    () => prixHT(prixTTC, form.tauxTVA),
    [prixTTC, form.tauxTVA],
  );
  const margeCalc = useMemo(() => margeBrute(prHT, coutCalc), [prHT, coutCalc]);

  const canSave =
    !!form.nom &&
    !!form.prixStr &&
    !Number.isNaN(Number.parseFloat(form.prixStr)) &&
    (form.consommablesStr === "" ||
      !Number.isNaN(Number.parseFloat(form.consommablesStr)));

  async function handleSave() {
    if (!canSave) {
      toast.error("Corrigez les champs invalides avant de sauvegarder.");
      return;
    }
    const payload: Omit<Recette, "id"> = {
      nom: form.nom,
      categorie: form.categorie,
      categorieTVA: form.categorieTVA,
      tauxTVA: form.tauxTVA,
      ingredients: stripRecipeLineKeys(form.ingredients),
      consommablesHT: Number.parseFloat(form.consommablesStr) || 0,
      prixVenteTTC: Number.parseFloat(form.prixStr) || 0,
      estSousRecette: form.estSousRecette,
      rendementPct: form.rendementPct,
      instructions: form.instructions,
    };
    try {
      if (editing) {
        await updateMut.mutateAsync({ ...payload, id: editing.id });
        toast.success("Recette mise à jour");
      } else {
        await createMut.mutateAsync(payload);
        toast.success("Recette créée");
      }
      setOpen(false);
    } catch (e) {
      toast.error(`Erreur : ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function confirmDelete(id: string) {
    try {
      await deleteMut.mutateAsync(id);
      toast.success("Recette supprimée");
    } catch (e) {
      const parents = findRecipeParents(id, recettes);
      if (parents.length) setUsageDialogId(id);
      else toast.error(`Erreur : ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setConfirmId(null);
    }
  }

  const filteredRecettes = useMemo(() => {
    let list = recettes.map((r) => {
      const cout = coutMatiereHT(r, ingredientsMap, recettes);
      const ph = prixHT(r.prixVenteTTC, r.tauxTVA);
      const marge = margeBrute(ph, cout);
      return { r, cout, ph, marge };
    });
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (x) =>
          x.r.nom.toLowerCase().includes(q) ||
          x.r.categorie.toLowerCase().includes(q),
      );
    }
    if (filterCat !== "Toutes") {
      list = list.filter((x) => x.r.categorie === filterCat);
    }
    if (usedInFilter) {
      list = list.filter((x) => (usageByRecipe.get(usedInFilter) || []).some((parent) => parent.recipe.id === x.r.id));
    }
    const min = fcMin !== "" ? Number.parseFloat(fcMin) : 0;
    const max = fcMax !== "" ? Number.parseFloat(fcMax) : 100;
    const foodCostOf = (x: { cout: number; ph: number }) =>
      x.ph > 0 ? (x.cout / x.ph) * 100 : 0;
    list = list.filter((x) => {
      const fc = foodCostOf(x);
      return fc >= min && fc <= max;
    });
    list.sort((a, b) => {
      let valA: string | number;
      let valB: string | number;
      switch (sortField) {
        case "nom":
          valA = a.r.nom;
          valB = b.r.nom;
          break;
        case "categorie":
          valA = a.r.categorie;
          valB = b.r.categorie;
          break;
        case "tauxTVA":
          valA = a.r.tauxTVA;
          valB = b.r.tauxTVA;
          break;
        case "prixVenteTTC":
          valA = a.r.prixVenteTTC;
          valB = b.r.prixVenteTTC;
          break;
        case "marge":
          valA = a.marge;
          valB = b.marge;
          break;
        default:
          valA = a.r.nom;
          valB = b.r.nom;
      }
      if (valA < valB) return sortDir === "asc" ? -1 : 1;
      if (valA > valB) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
    return list;
  }, [
    recettes,
    ingredientsMap,
    search,
    filterCat,
    usedInFilter,
    sortField,
    sortDir,
    fcMin,
    fcMax,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredRecettes.length / PAGE_SIZE),
  );
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () =>
      filteredRecettes.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredRecettes, safePage],
  );

  const isPending = createMut.isPending || updateMut.isPending;

  function SortIcon({ field }: { field: SortField }) {
    if (sortField !== field)
      return <ChevronDown className="h-3 w-3 opacity-30 inline ml-1" />;
    return sortDir === "asc" ? (
      <ChevronUp className="h-3 w-3 inline ml-1" />
    ) : (
      <ChevronDown className="h-3 w-3 inline ml-1" />
    );
  }

  return (
    <div className="space-y-6" data-ocid="recettes.page">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <BookOpen className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Recettes</h2>
            <p className="text-sm text-muted-foreground">
              Produits vendus — composition, prix et marges
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>manageRecipeCategory("create","")}>Gérer les catégories</Button><Button onClick={openAdd} data-ocid="recettes.open_modal_button"><Plus className="mr-2 h-4 w-4" /> Ajouter une recette</Button></div>
      </div>

      {/* Filtres */}
      <Card className="bg-card">
        <CardContent className="pt-4 pb-4">
          <div className="flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Rechercher une recette..."
                value={search}
                onChange={(e) => handleSearch(e.target.value)}
                className="pl-9 pr-8"
                data-ocid="recettes.search_input"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => handleSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Effacer la recherche"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <SearchableSelect
              options={[
                { value: "", label: "Toutes les recettes" },
                ...recettes.map((r) => ({ value: r.id, label: r.nom })),
              ]}
              value={usedInFilter}
              onChange={(value) => { setUsedInFilter(value); setPage(1); }}
              placeholder="Utilisée dans…"
              searchPlaceholder="Rechercher une préparation…"
              className="w-[210px]"
              data-ocid="recettes.used_in_filter"
            />
            <SearchableSelect
              options={[
                { value: "Toutes", label: "Toutes les catégories" },
                ...categories.map((c) => ({ value: c, label: c })),
              ]}
              value={filterCat}
              onChange={handleCatChange}
              placeholder="Catégorie"
              searchPlaceholder="Rechercher une catégorie…"
              className="w-[180px]"
              data-ocid="recettes.select"
            />
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min="0"
                max="100"
                placeholder="FC min %"
                value={fcMin}
                onChange={(e) => {
                  setFcMin(e.target.value);
                  setPage(1);
                }}
                className="w-[90px] text-sm"
                data-ocid="recettes.fc_min_input"
              />
              <span className="text-muted-foreground text-xs">–</span>
              <Input
                type="number"
                min="0"
                max="100"
                placeholder="FC max %"
                value={fcMax}
                onChange={(e) => {
                  setFcMax(e.target.value);
                  setPage(1);
                }}
                className="w-[90px] text-sm"
                data-ocid="recettes.fc_max_input"
              />
            </div>
            <Badge variant="secondary" className="text-xs px-3 py-1.5">
              {filteredRecettes.length} résultat
              {filteredRecettes.length !== 1 ? "s" : ""}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card><CardContent className="flex flex-wrap items-end gap-3 pt-4"><div className="text-sm font-medium mr-auto">Repères de rentabilité</div><label className="grid gap-1 text-xs">Alerte food cost (%)<Input type="number" min="0" max="100" value={foodCostAlert} onChange={e=>setFoodCostAlert(Number(e.target.value))} className="w-28"/></label><label className="grid gap-1 text-xs">Cible (%)<Input type="number" min="1" max="100" value={targetFoodCost} onChange={e=>setTargetFoodCost(Number(e.target.value))} className="w-24"/></label><label className="grid gap-1 text-xs">Période inflation (jours)<Input type="number" min="1" value={periodDays} onChange={e=>setPeriodDays(Number(e.target.value))} className="w-32"/></label><Button size="sm" variant="outline" onClick={()=>saveCuisineParams.mutate({seuilFoodCost:foodCostAlert,foodCostCible:targetFoodCost,periodeInflationJours:periodDays})}>Enregistrer</Button><div className="flex flex-wrap gap-1.5 w-full border-t pt-3">{categories.map((c,i)=><span key={c} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs">{c}<button onClick={()=>void manageRecipeCategory("rename",c)} className="text-primary">Renommer</button><button onClick={()=>void manageRecipeCategory("delete",c)} className="text-muted-foreground hover:text-destructive">×</button><button disabled={i===0} onClick={()=>void manageRecipeCategory("move",c)}>↑</button><button disabled={i===categories.length-1} onClick={()=>void manageRecipeCategory("move",c)}>↓</button></span>)}<Button size="sm" variant="outline" onClick={()=>void manageRecipeCategory("create","")}><Plus className="mr-1 h-3 w-3"/>Ajouter une catégorie</Button></div></CardContent></Card>
      {/* Table */}
      <div className="rounded-lg border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead
                className="cursor-pointer hover:bg-muted/60"
                onClick={() => toggleSort("nom")}
              >
                Nom <SortIcon field="nom" />
              </TableHead>
              <TableHead
                className="cursor-pointer hover:bg-muted/60"
                onClick={() => toggleSort("categorie")}
              >
                Catégorie <SortIcon field="categorie" />
              </TableHead>
              <TableHead
                className="cursor-pointer hover:bg-muted/60"
                onClick={() => toggleSort("tauxTVA")}
              >
                TVA <SortIcon field="tauxTVA" />
              </TableHead>
              <TableHead className="text-right">Prix HT</TableHead>
              <TableHead
                className="text-right cursor-pointer hover:bg-muted/60"
                onClick={() => toggleSort("prixVenteTTC")}
              >
                Prix TTC <SortIcon field="prixVenteTTC" />
              </TableHead>
              <TableHead className="text-right">Coût matière</TableHead>
              <TableHead
                className="text-right cursor-pointer hover:bg-muted/60"
                onClick={() => toggleSort("marge")}
              >
                Marge <SortIcon field="marge" />
              </TableHead>
              <TableHead className="text-center">#Ing</TableHead>
              <TableHead className="w-[80px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              SKELETON_ROWS.map((row) => (
                <TableRow key={row}>
                  {SKELETON_COLS.map((col) => (
                    <TableCell key={col}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : filteredRecettes.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={9}
                  className="text-center text-muted-foreground py-12"
                  data-ocid="recettes.empty_state"
                >
                  <BookOpen className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  <p>
                    {recettes.length === 0
                      ? "Aucune recette. Ajoutez vos plats et boissons."
                      : "Aucun résultat pour ce filtre."}
                  </p>
                </TableCell>
              </TableRow>
            ) : (
              paginated.map(({ r, cout, ph, marge }, idx) => (
                <TableRow
                  key={r.id}
                  data-ocid={`recettes.item.${(safePage - 1) * PAGE_SIZE + idx + 1}`}
                >
                  <TableCell className="font-medium">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{r.nom}</span>
                      {(() => {
                        const parents = usageByRecipe.get(r.id) || [];
                        if (!parents.length) return null;
                        return <button type="button" onClick={() => setUsageDialogId(r.id)} className="rounded-full focus:outline-none focus:ring-2 focus:ring-ring" aria-label={`Afficher les ${parents.length} recettes qui utilisent ${r.nom}`}>
                          <Badge variant="outline" className="cursor-pointer whitespace-nowrap text-[10px] text-primary hover:bg-primary/10">Utilisée dans {parents.length} recette{parents.length > 1 ? "s" : ""}</Badge>
                        </button>;
                      })()}
                      {usedInFilter && (() => {
                        const usage = (usageByRecipe.get(usedInFilter) || []).find((parent) => parent.recipe.id === r.id);
                        return usage ? <Badge variant="secondary" className="text-[10px]">{usage.indirect ? `Indirecte · via ${usage.via.join(" → ")}` : "Usage direct"}</Badge> : null;
                      })()}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="text-xs">
                      {r.categorie}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {r.tauxTVA} %
                  </TableCell>
                  <TableCell className="text-right text-sm">
                    {fmtEur(ph)}
                  </TableCell>
                  <TableCell className="text-right">
                    {fmtEur(r.prixVenteTTC)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium">{fmtEur(cout)}</TableCell>
                  <TableCell className="text-right">
                    <Badge
                      variant="outline"
                      className={`text-xs font-semibold ${margeBadge(marge)}`}
                    >
                      {fmtPct(marge)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center text-sm text-muted-foreground">
                    {r.ingredients.length}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1 justify-end">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => openEdit(r)}
                        data-ocid={`recettes.edit_button.${(safePage - 1) * PAGE_SIZE + idx + 1}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => setConfirmId(r.id)}
                        data-ocid={`recettes.delete_button.${(safePage - 1) * PAGE_SIZE + idx + 1}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {!isLoading && filteredRecettes.length > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Page {safePage} / {totalPages} — {filteredRecettes.length} résultat
            {filteredRecettes.length !== 1 ? "s" : ""}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              data-ocid="recettes.pagination_prev"
            >
              ← Précédent
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              data-ocid="recettes.pagination_next"
            >
              Suivant →
            </Button>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="recipe-modal !w-[95vw] !max-w-[1400px] !h-[92vh] !max-h-[92vh] overflow-y-auto overflow-x-hidden box-border"
          data-ocid="recettes.dialog"
        >
          <DialogHeader>
            <DialogTitle>
              {editing ? "Modifier la recette" : "Nouvelle recette"}
            </DialogTitle>
          </DialogHeader>
          <div className="recipe-sheet grid gap-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label>Nom de la recette</Label>
                <Input
                  value={form.nom}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, nom: e.target.value }))
                  }
                  placeholder="Ex: Burger Classique"
                  data-ocid="recettes.input"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Catégorie</Label>
                <SearchableSelect
                  options={categories.map((c) => ({ value: c, label: c }))}
                  value={form.categorie}
                  onChange={(v) => setForm((f) => ({ ...f, categorie: v }))}
                  placeholder="Catégorie"
                  searchPlaceholder="Rechercher…"
                />
              </div>
            </div>

            <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
              <input type="checkbox" checked={form.estSousRecette} onChange={e => setForm(f => ({ ...f, estSousRecette: e.target.checked }))} className="mt-1" />
              <span><strong>Préparation de base / sous-recette</strong><span className="block text-muted-foreground">Réutilisable comme ingrédient dans d’autres recettes; son coût matière sera propagé.</span></span>
            </label>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-1.5">
                <Label>Taux TVA</Label>
                <SearchableSelect
                  options={TVA_OPTS.map((t) => ({
                    value: t.label,
                    label: t.label,
                  }))}
                  value={form.categorieTVA}
                  onChange={setTVA}
                  placeholder="TVA"
                  searchPlaceholder="Rechercher…"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Prix de vente TTC (€)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={form.prixStr}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      prixStr: e.target.value,
                      prixVenteTTC: Number.parseFloat(e.target.value) || 0,
                    }))
                  }
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label>Consommables HT (€) — emballages, serviettes…</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={form.consommablesStr}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    consommablesStr: e.target.value,
                    consommablesHT: Number.parseFloat(e.target.value) || 0,
                  }))
                }
              />
            </div>

            <section className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2" aria-label="Fiche technique">
              <label className="grid gap-1 text-xs">Rendement de la recette (%)<Input aria-label="Rendement recette" type="number" min="1" max="100" value={form.rendementPct} onChange={e=>setForm(f=>({...f,rendementPct:Math.min(100,Math.max(1,Number(e.target.value)||100))}))}/></label>
              <label className="grid gap-1 text-xs sm:col-span-1">Instructions de préparation<textarea aria-label="Instructions recette" className="min-h-16 rounded-md border bg-background p-2 text-sm" value={form.instructions} onChange={e=>setForm(f=>({...f,instructions:e.target.value}))}/></label>
              <div className="sm:col-span-2"><p className="text-xs font-medium">Allergènes déclarés (14 UE) · auto-propagés des ingrédients/sous-recettes à l’impression</p><div className="mt-2 flex flex-wrap gap-2">{propagatedAllergens(form,recettes,ingredients).map(a=><Badge key={a} variant="outline" className="border-amber-400 text-amber-900">{a}</Badge>)}</div></div>
              <Button type="button" size="sm" variant="outline" className="w-fit print:hidden" onClick={()=>window.print()}>Imprimer la fiche technique</Button>
            </section>
            {/* Récap calculs */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3 rounded-lg bg-muted/60 text-sm">
              <div>
                <p className="text-muted-foreground text-xs mb-0.5">
                  Coût matière HT
                </p>
                <p className="font-semibold">{fmtEur(coutCalc)}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs mb-0.5">
                  Prix HT calculé
                </p>
                <p className="font-semibold">{fmtEur(prHT)}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs mb-0.5">Food cost · prix conseillé</p>
                <p className={`font-semibold ${prHT>0&&coutCalc/prHT*100>foodCostAlert?"text-destructive":""}`}>{prHT>0?`${(coutCalc/prHT*100).toFixed(1)} %`:"—"} · {targetFoodCost>0?fmtEur(coutCalc/(targetFoodCost/100)):"—"} HT</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs mb-0.5">
                  Marge brute
                </p>
                <p className={`font-semibold ${margeColor(margeCalc)}`}>
                  {fmtPct(margeCalc)}
                </p>
              </div>
            </div>

            {/* Composition: sélecteur unifié + tableau des lignes */}
            <section className="space-y-3" aria-label="Composition de la recette">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Label>Composition</Label>
                  <p className="text-xs text-muted-foreground">{form.ingredients.length} ligne{form.ingredients.length > 1 ? "s" : ""} · Sous-total ingrédients {fmtEur(form.ingredients.reduce((sum, line) => {
                    const child = line.recetteId ? recettes.find((r) => r.id === line.recetteId) : undefined;
                    const ing = line.ingredientId ? ingredientsMap.get(line.ingredientId) : undefined;
                    return sum + (Number(line.quantite) || 0) * (child ? coutMatiereHT(child, ingredientsMap, recettes) : ing ? ing.prixUnitaireHT : 0);
                  }, 0))}</p>
                </div>
                <Popover open={openPickerKey === "add"} onOpenChange={(next) => setOpenPickerKey(next ? "add" : null)}>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="outline" size="sm"><PlusCircle className="mr-1 h-4 w-4"/>Ajouter un élément</Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0" onOpenAutoFocus={(e) => e.preventDefault()}>
                    <div className="border-b p-2"><Input autoFocus placeholder="Rechercher un ingrédient ou une préparation…" value={pickerSearches.add ?? ""} onChange={(e) => setPickerSearches((prev) => ({ ...prev, add: e.target.value }))} onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const q = (pickerSearches.add ?? "").toLocaleLowerCase("fr");
                      const item = ingredients.find((i) => i.nom.toLocaleLowerCase("fr").includes(q)) ?? recettes.find((r) => r.estSousRecette && r.id !== editing?.id && !wouldCreateRecipeCycle(editing?.id ?? "__new__", r.id, recettes) && r.nom.toLocaleLowerCase("fr").includes(q));
                      if (item && "prixUnitaireHT" in item) addCompositionItem({ ingredientId: item.id, unite: item.unite });
                      else if (item) addCompositionItem({ recetteId: item.id, unite: "U" });
                    }}/></div>
                    <div className="max-h-64 overflow-y-auto p-2">
                      {(() => {
                        const q = (pickerSearches.add ?? "").trim().toLocaleLowerCase("fr");
                        const availableIngredients = ingredients.filter((i) => i.nom.toLocaleLowerCase("fr").includes(q));
                        const availableRecipes = recettes.filter((r) => r.estSousRecette && r.id !== editing?.id && !wouldCreateRecipeCycle(editing?.id ?? "__new__", r.id, recettes) && r.nom.toLocaleLowerCase("fr").includes(q));
                        return <>
                          <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ingrédients <Badge variant="secondary" className="ml-1">{availableIngredients.length}</Badge></p>
                          {availableIngredients.map((item) => <button key={item.id} type="button" className="flex w-full items-center justify-between rounded px-2 py-2 text-left text-sm hover:bg-accent" onClick={() => addCompositionItem({ ingredientId: item.id, unite: item.unite })}><span>{item.nom}</span><Badge variant="outline">{item.famille ?? "Ingrédient"} · {item.unite}</Badge></button>)}
                          <p className="mt-2 border-t px-2 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Préparations de base <Badge variant="secondary" className="ml-1">{availableRecipes.length}</Badge></p>
                          {availableRecipes.map((item) => <button key={item.id} type="button" className="flex w-full items-center justify-between rounded px-2 py-2 text-left text-sm hover:bg-accent" onClick={() => addCompositionItem({ recetteId: item.id, unite: "U" })}><span>{item.nom}</span><Badge>Préparation</Badge></button>)}
                          {availableIngredients.length + availableRecipes.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Aucun résultat</p>}
                        </>;
                      })()}
                    </div>
                    <p className="border-t px-3 py-2 text-xs text-muted-foreground">Entrée ajoute le premier résultat correspondant.</p>
                  </PopoverContent>
                </Popover>
              </div>
              {form.ingredients.length === 0 ? <p className="rounded-lg border border-dashed py-5 text-center text-sm text-muted-foreground">Aucun élément dans la composition.</p> :
                <div className="w-full max-w-full overflow-x-auto rounded-md border">
                  <table className="w-full min-w-[700px] text-sm">
                    <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2">Nom</th><th className="w-32 px-2 py-2">Qté</th><th className="w-28 px-2 py-2">Unité</th><th className="w-28 px-3 py-2 text-right">Coût HT</th><th className="w-20 px-2 py-2 text-center">Ordre</th><th className="w-12 px-2 py-2"/></tr></thead>
                    <tbody className="divide-y">
                      {form.ingredients.map((ri, idx) => {
                        const key = ri._key;
                        const childRecipe = ri.recetteId ? recettes.find((r) => r.id === ri.recetteId) : undefined;
                        const ing = ri.ingredientId ? ingredientsMap.get(ri.ingredientId) : undefined;
                        const query = pickerSearches[key] ?? "";
                        const q = query.trim().toLocaleLowerCase("fr");
                        const rowIngredients = ingredients.filter((i) => i.nom.toLocaleLowerCase("fr").includes(q));
                        const rowRecipes = recettes.filter((r) => r.estSousRecette && r.id !== editing?.id && !wouldCreateRecipeCycle(editing?.id ?? "__new__", r.id, recettes) && r.nom.toLocaleLowerCase("fr").includes(q));
                        return <tr key={key}>
                          <td className="p-2">
                            <Popover open={openPickerKey === key} onOpenChange={(next) => setOpenPickerKey(next ? key : null)}>
                              <PopoverTrigger asChild><button type="button" className="flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-background px-3 text-left" aria-label={`Choisir l’élément de la ligne ${idx + 1}`}><span className="truncate">{childRecipe ? childRecipe.nom : ing ? ing.nom : "Sélectionner…"}</span><ChevronDown className="h-4 w-4 shrink-0 opacity-50"/></button></PopoverTrigger>
                              <PopoverContent align="start" className="w-[min(24rem,calc(100vw-2rem))] p-0" onOpenAutoFocus={(e) => e.preventDefault()}>
                                <div className="border-b p-2"><Input autoFocus placeholder="Rechercher…" value={query} onChange={(e) => setPickerSearches((prev) => ({ ...prev, [key]: e.target.value }))} onKeyDown={(e) => {
                                  if (e.key !== "Enter") return;
                                  e.preventDefault();
                                  if (rowIngredients[0]) updateLine(key, { ingredientId: rowIngredients[0].id, recetteId: undefined, unite: rowIngredients[0].unite });
                                  else if (rowRecipes[0]) updateLine(key, { ingredientId: "", recetteId: rowRecipes[0].id, unite: "U" });
                                  else return;
                                  setOpenPickerKey(null);
                                }}/></div>
                                <div className="max-h-56 overflow-y-auto p-2">
                                  <p className="px-2 py-1 text-xs font-semibold uppercase text-muted-foreground">Ingrédients</p>
                                  {rowIngredients.map((i) => <button key={i.id} type="button" className="flex w-full items-center justify-between rounded px-2 py-2 text-left text-sm hover:bg-accent" onClick={() => { updateLine(key, { ingredientId: i.id, recetteId: undefined, unite: i.unite }); setOpenPickerKey(null); setPickerSearches((prev) => ({ ...prev, [key]: "" })); }}>{i.nom}<Badge variant="outline">{i.famille ?? "Ingrédient"}</Badge></button>)}
                                  <p className="mt-2 border-t px-2 pt-2 text-xs font-semibold uppercase text-muted-foreground">Préparations de base</p>
                                  {rowRecipes.map((r) => <button key={r.id} type="button" className="flex w-full items-center justify-between rounded px-2 py-2 text-left text-sm hover:bg-accent" onClick={() => { updateLine(key, { ingredientId: "", recetteId: r.id, unite: "U" }); setOpenPickerKey(null); setPickerSearches((prev) => ({ ...prev, [key]: "" })); }}>{r.nom}<Badge>Préparation</Badge></button>)}
                                  {rowIngredients.length + rowRecipes.length === 0 && <p className="py-3 text-center text-sm text-muted-foreground">Aucun résultat</p>}
                                </div>
                              </PopoverContent>
                            </Popover>
                          </td>
                          <td className="p-2"><Input ref={(el) => { if (el) quantityRefs.current.set(key, el); else quantityRefs.current.delete(key); }} type="number" step="0.001" min="0" aria-label={`Quantité ligne ${idx + 1}`} placeholder="Qté" className="w-full" value={ri.quantite || ""} onChange={(e) => updateLine(key, { quantite: Number.parseFloat(e.target.value) || 0 })}/><label className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">Rendement %<Input type="number" min="1" max="100" aria-label={`Rendement ligne ${idx+1}`} className="h-7 w-16 px-1" value={ri.rendementPct ?? 100} onChange={e=>updateLine(key,{rendementPct:Math.min(100,Math.max(1,Number(e.target.value)||100))})}/></label></td>
                          <td className="p-2"><select aria-label={`Unité ligne ${idx + 1}`} value={ri.unite} onChange={(e) => updateLine(key, { unite: e.target.value })} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">{(childRecipe ? ["U", ...MEASUREMENT_UNITS] : MEASUREMENT_UNITS).map((u) => <option key={u} value={u}>{u}</option>)}</select></td>
                          <td className="px-3 py-2 text-right tabular-nums">{childRecipe ? fmtEur(ri.quantite * coutMatiereHT(childRecipe, ingredientsMap, recettes)) : ing ? fmtEur(ri.quantite * ing.prixUnitaireHT) : "—"}</td>
                          <td className="px-2 py-2"><div className="flex justify-center"><Button type="button" variant="ghost" size="icon" aria-label="Monter" disabled={idx === 0} onClick={() => moveLine(key, -1)}><ArrowUp className="h-4 w-4"/></Button><Button type="button" variant="ghost" size="icon" aria-label="Descendre" disabled={idx === form.ingredients.length - 1} onClick={() => moveLine(key, 1)}><ArrowDown className="h-4 w-4"/></Button></div></td>
                          <td className="px-2 py-2"><Button type="button" variant="ghost" size="icon" aria-label={`Supprimer ligne ${idx + 1}`} onClick={() => removeLine(key)}><X className="h-4 w-4"/></Button></td>
                        </tr>;
                      })}
                    </tbody>
                  </table>
                </div>}
            </section>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              data-ocid="recettes.cancel_button"
            >
              Annuler
            </Button>
            <Button
              onClick={handleSave}
              disabled={isPending || !canSave}
              data-ocid="recettes.submit_button"
            >
              {isPending ? "Sauvegarde..." : "Sauvegarder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Liste des recettes parentes */}
      <Dialog open={!!usageDialogId} onOpenChange={(open) => { if (!open) setUsageDialogId(null); }}>
        <DialogContent data-ocid="recettes.usage_dialog">
          <DialogHeader>
            <DialogTitle>Utilisée dans</DialogTitle>
          </DialogHeader>
          {(() => {
            const target = recettes.find((r) => r.id === usageDialogId);
            const parents = usageDialogId ? findRecipeParents(usageDialogId, recettes) : [];
            return <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{target ? `« ${target.nom} » est utilisée dans ${parents.length} recette${parents.length === 1 ? "" : "s"}.` : "Cette préparation est référencée par les recettes suivantes :"}</p>
              {parents.length ? <ul className="max-h-72 space-y-2 overflow-y-auto">{parents.map(({ recipe, indirect, via }) => <li key={recipe.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                <span className="min-w-0"><span className="font-medium">{recipe.nom}</span>{indirect && <span className="ml-2 text-xs text-muted-foreground">Indirecte · via {via.join(" → ")}</span>}</span>
                <Button size="sm" variant="outline" onClick={() => { setUsageDialogId(null); openEdit(recipe); }}>Ouvrir</Button>
              </li>)}</ul> : <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Aucune recette parente trouvée.</p>}
            </div>;
          })()}
          <DialogFooter><Button variant="outline" onClick={() => setUsageDialogId(null)}>Fermer</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!confirmId} onOpenChange={() => setConfirmId(null)}>
        <DialogContent data-ocid="recettes.confirm_dialog">
          <DialogHeader>
            <DialogTitle>Supprimer la recette ?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Cette action est irréversible.
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmId(null)}
              data-ocid="recettes.cancel_button"
            >
              Annuler
            </Button>
            <Button
              variant="destructive"
              onClick={() => confirmId && confirmDelete(confirmId)}
              disabled={deleteMut.isPending}
              data-ocid="recettes.confirm_button"
            >
              {deleteMut.isPending ? "Suppression..." : "Supprimer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
