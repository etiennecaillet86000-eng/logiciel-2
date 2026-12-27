import { migrateIngredientFamilies } from "./ingredientFamilyMigration.mjs";
const COLLECTIONS = [
  "ingredients", "recettes", "fraisFixes", "mixProduitParCategorie", "mouvementsStock",
  "ventesRecettes", "emprunts", "associesGerants", "salaries", "amortissements", "familles",
];
const JOURNAL_COLLECTIONS = ["tickets", "factures", "pertes", "historiquePrix", "documents", "encaissementsClients", "vatSettlements"];
const DATED_COLLECTIONS = [
  ...COLLECTIONS.filter((key) => ["mouvementsStock", "ventesRecettes", "emprunts", "amortissements"].includes(key)),
  ...JOURNAL_COLLECTIONS,
];
const NUMERIC_FIELDS = [
  "quantite", "prixHT", "prixUnitaireHT", "prixVenteTTC", "totalHT", "totalTTC", "montant",
  "tauxAnnuel", "dureeMois", "differeMois", "coutTotal", "bienValeur", "bienDureeAns",
  "stockInitial", "seuilSecurite", "salaireAnnuelBrut", "remunerationAnnuelle", "apportCapital",
  "partsCapital", "dividendesAnnuels", "ht", "ttc", "amount", "commissionTitres",
];
const MAX_SAFE_MAGNITUDE = Number.MAX_SAFE_INTEGER;
const NON_NEGATIVE_FIELDS = new Set(NUMERIC_FIELDS);
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const serialize = (value) => JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item);

/** Validate un export/sauvegarde sans écrire aucun état. Retourne les données normalisées par l'appelant. */
export function validateImportPayload(payload) {
  if (!isRecord(payload)) throw new Error("Fichier JSON non reconnu");
  if (payload.format !== undefined && payload.format !== "gestion-resto-local") throw new Error("Format de sauvegarde non reconnu");
  if (payload.format === "gestion-resto-local") {
    const version = payload.version;
    if (version !== undefined && (!Number.isInteger(version) || version < 1 || version > 3)) throw new Error("Version de sauvegarde non prise en charge");
    if (payload.data === undefined) throw new Error("Donnée invalide : data manquante");
  }
  const data = payload.format === "gestion-resto-local" ? payload.data : payload;
  if (!isRecord(data)) throw new Error("Fichier JSON non reconnu");
  if (data.categoriesRecettes !== undefined && !Array.isArray(data.categoriesRecettes)) throw new Error("Donnée invalide : categoriesRecettes doit être une liste");
  if (Array.isArray(data.categoriesRecettes) && data.categoriesRecettes.some(x => typeof x !== "string" || !x.trim())) throw new Error("Donnée invalide : categoriesRecettes doit contenir des libellés texte");
  for (const key of COLLECTIONS) {
    if (!Array.isArray(data[key])) throw new Error(`Donnée invalide : ${key} doit être une liste`);
    if (key === "familles") {
      if (data[key].some((value) => typeof value !== "string")) throw new Error("Donnée invalide : familles doit contenir des libellés texte");
    } else validateRows(data[key], key);
  }
  if (!isRecord(data.journal)) throw new Error("Donnée invalide : journal");
  for (const key of JOURNAL_COLLECTIONS) {
    const rows = data.journal[key];
    if (rows !== undefined && !Array.isArray(rows)) throw new Error(`Donnée invalide : journal.${key} doit être une liste`);
    if (Array.isArray(rows)) validateRows(rows, `journal.${key}`);
  }
  if (data.exercices !== undefined) {
    if (!Array.isArray(data.exercices)) throw new Error("Donnée invalide : exercices doit être une liste");
    const exercises = data.exercices;
    for (let i = 0; i < exercises.length; i++) {
      const ex = exercises[i];
      if (!isRecord(ex) || typeof ex.id !== "string" || !ex.id || typeof ex.nom !== "string" ||
          !validDate(ex.dateDebut) || !validDate(ex.dateFin) || ex.dateDebut > ex.dateFin ||
          !["ouvert", "clos"].includes(ex.statut)) {
        throw new Error(`Exercice invalide (ligne ${i + 1})`);
      }
    }
    const ordered = [...exercises].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
    for (let i = 1; i < ordered.length; i++) {
      if (ordered[i].dateDebut <= ordered[i - 1].dateFin) throw new Error("Les périodes des exercices se chevauchent");
    }
  }
  if (data.auditLog !== undefined) {
    if (!Array.isArray(data.auditLog)) throw new Error("Donnée invalide : auditLog doit être une liste");
    for (let i = 0; i < data.auditLog.length; i++) {
      const event = data.auditLog[i];
      if (!isRecord(event) || typeof event.id !== "string" || !event.id || typeof event.date !== "string" || Number.isNaN(Date.parse(event.date)) || typeof event.type !== "string" || typeof event.action !== "string") throw new Error(`Événement d’historique invalide (ligne ${i + 1})`);
    }
  }
  if (data.nextId !== undefined && (!Number.isSafeInteger(Number(data.nextId)) || Number(data.nextId) < 1)) throw new Error("Donnée invalide : nextId doit être un entier positif");
  if (payload.auxiliary !== undefined && !isRecord(payload.auxiliary)) throw new Error("Données auxiliaires invalides");
  validateReferences(data);
  return data;
}

function validateRows(rows, label) {
  const ids = new Set();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!isRecord(row)) throw new Error(`Donnée invalide : ${label}[${i}] doit être un objet`);
    if (typeof row.id === "string" || typeof row.id === "number") {
      const id = String(row.id);
      if (ids.has(id)) throw new Error(`Identifiant dupliqué dans ${label} : ${id}`);
      ids.add(id);
    }
    for (const field of ["date", "dateDebut", "dateFin", "dateMiseService", "datePaiement", "dateEnvoi"]) {
      if (row[field] !== undefined && row[field] !== null && row[field] !== "" && !validDate(String(row[field]).slice(0, 10))) {
        throw new Error(`Date invalide : ${label}[${i}].${field}`);
      }
    }
    if (label === "journal.historiquePrix") {
      if (row.ingredientId === undefined || row.ingredientId === null || row.ingredientId === "") throw new Error(`Ingrédient requis : ${label}[${i}].ingredientId`);
      if (row.source !== undefined && !["manuel", "facture"].includes(row.source)) throw new Error(`Source de prix invalide : ${label}[${i}].source`);
      if (row.fournisseur !== undefined && typeof row.fournisseur !== "string") throw new Error(`Fournisseur invalide : ${label}[${i}].fournisseur`);
    }
    for (const field of NUMERIC_FIELDS) {
      if (row[field] !== undefined && row[field] !== null && row[field] !== "") {
        const number = Number(row[field]);
        if (!Number.isFinite(number) || Math.abs(number) > MAX_SAFE_MAGNITUDE) throw new Error(`Valeur numérique invalide : ${label}[${i}].${field}`);
        if (NON_NEGATIVE_FIELDS.has(field) && number < 0) throw new Error(`Valeur négative interdite : ${label}[${i}].${field}`);
      }
    }
  }
}
function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}


function validateReferences(data) {
  const index = (collection) => new Set((Array.isArray(collection) ? collection : []).map((row) => String(row?.id ?? "")));
  const ingredients = index(data.ingredients), recipes = index(data.recettes);
  const loans = index(data.emprunts), assets = index(data.amortissements);
  const requireId = (rows, label) => rows.forEach((row, i) => {
    if (typeof row.id !== "string" && typeof row.id !== "number") throw new Error(`Identifiant requis : ${label}[${i}]`);
    if (String(row.id).trim() === "") throw new Error(`Identifiant requis : ${label}[${i}]`);
  });
  for (const [key, label] of [["ingredients", "ingredients"], ["recettes", "recettes"], ["emprunts", "emprunts"], ["amortissements", "amortissements"]]) requireId(data[key], label);
  const ref = (id, ids, label, path) => { if (id !== undefined && id !== null && id !== "" && !ids.has(String(id))) throw new Error(`Référence introuvable (${label}) : ${path} (${id})`); };
  for (const [i, price] of (data.journal?.historiquePrix || []).entries()) ref(price.ingredientId, ingredients, "ingrédient prix", `journal.historiquePrix[${i}].ingredientId`);
  for (const [i, recipe] of data.recettes.entries()) {
    if (recipe.ingredients !== undefined && !Array.isArray(recipe.ingredients)) throw new Error(`Donnée invalide : recettes[${i}].ingredients`);
    for (const [j, item] of (recipe.ingredients || []).entries()) {
      if (!isRecord(item)) throw new Error(`Donnée invalide : recettes[${i}].ingredients[${j}]`);
      if (item.recetteId) ref(item.recetteId, recipes, "sous-recette", `recettes[${i}].ingredients[${j}].recetteId`);
      else ref(item.ingredientId, ingredients, "ingrédient", `recettes[${i}].ingredients[${j}].ingredientId`);
      nonNegative(item.quantite, `recettes[${i}].ingredients[${j}].quantite`);
    }
  }
  const visiting = new Set(), visited = new Set();
  const visitRecipe = (id) => {
    if (visiting.has(String(id))) throw new Error(`Cycle détecté dans les sous-recettes : ${id}`);
    if (visited.has(String(id))) return;
    visiting.add(String(id));
    const recipe = data.recettes.find((row) => String(row.id) === String(id));
    for (const line of recipe?.ingredients || []) if (line.recetteId) visitRecipe(line.recetteId);
    visiting.delete(String(id)); visited.add(String(id));
  };
  for (const recipe of data.recettes) visitRecipe(recipe.id);
  for (const [i, row] of data.mouvementsStock.entries()) ref(row.ingredientId, ingredients, "ingrédient", `mouvementsStock[${i}].ingredientId`);
  for (const [i, row] of data.ventesRecettes.entries()) ref(row.recetteId, recipes, "recette", `ventesRecettes[${i}].recetteId`);
  for (const [i, row] of data.emprunts.entries()) ref(row.amortissementLieId, assets, "immobilisation", `emprunts[${i}].amortissementLieId`);
  for (const [i, row] of data.amortissements.entries()) ref(row.empruntLieId, loans, "emprunt", `amortissements[${i}].empruntLieId`);
  const journal = data.journal || {};
  for (const [i, row] of (journal.pertes || []).entries()) {
    if (row.type === "ingredient") ref(row.ingredientId, ingredients, "ingrédient", `journal.pertes[${i}].ingredientId`);
    if (row.type === "recette") ref(row.recetteId, recipes, "recette", `journal.pertes[${i}].recetteId`);
  }
  for (const key of ["tickets", "documents"]) for (const [i, row] of (journal[key] || []).entries()) for (const [j, line] of (row.lines || []).entries()) {
    if (line.recetteId) ref(line.recetteId, recipes, "recette", `journal.${key}[${i}].lines[${j}].recetteId`);
    if (key === "tickets" && !line.recetteId) throw new Error(`Référence recette requise : journal.tickets[${i}].lines[${j}]`);
  }
  for (const [i, row] of (journal.factures || []).entries()) for (const [j, line] of (row.lines || []).entries()) {
    if (line.ingredientId) ref(line.ingredientId, ingredients, "ingrédient", `journal.factures[${i}].lines[${j}].ingredientId`);
    if (line.fixedAssetId) ref(line.fixedAssetId, assets, "immobilisation", `journal.factures[${i}].lines[${j}].fixedAssetId`);
  }
  for (const [i, row] of (journal.encaissementsClients || []).entries()) if (row.factureId) {
    const docs = new Set((journal.documents || []).map((doc) => String(doc.id)));
    ref(row.factureId, docs, "facture", `journal.encaissementsClients[${i}].factureId`);
  }
  if (data.exerciceCourantId && !(data.exercices || []).some((ex) => ex.id === data.exerciceCourantId)) throw new Error("Référence introuvable : exerciceCourantId");
  for (const [i, ex] of (data.exercices || []).entries()) {
    if (ex.openingBalances !== undefined && !isRecord(ex.openingBalances)) throw new Error(`Donnée invalide : exercices[${i}].openingBalances`);
    for (const value of Object.values(ex.openingBalances || {})) nonNegative(value, `exercices[${i}].openingBalances`);
  }
}
function nonNegative(value, path) {
  if (value === undefined || value === null || value === "") return;
  const number = Number(value);
  if (!Number.isFinite(number) || Math.abs(number) > MAX_SAFE_MAGNITUDE) throw new Error(`Valeur numérique invalide : ${path}`);
  if (number < 0) throw new Error(`Valeur négative interdite : ${path}`);
}

/** Migration déterministe des sauvegardes historiques vers le format courant (v3). */
export function migrateBackupPayload(payload) {
  if (!isRecord(payload)) return payload;
  if (payload.format !== "gestion-resto-local") return migrateIngredientFamilies(payload);
  const version = payload.version ?? 1;
  if (!Number.isInteger(version) || version < 1 || version > 3) throw new Error("Version de sauvegarde non prise en charge");
  let data = isRecord(payload.data) ? { ...payload.data } : payload.data;
  if (version <= 2 && isRecord(data)) data.auditLog = Array.isArray(data.auditLog) ? data.auditLog : [];
  if (isRecord(data)) data = migrateIngredientFamilies(data);
  return { ...payload, version: 3, data };
}

/** Refuse toute création, modification ou suppression d'écriture datée dans un exercice clôturé. */
export function assertExerciseSetUpdate(before, after, { allowReopen = false, allowDeleteClosed = false } = {}) {
  const priorExercises = Array.isArray(before?.exercices) ? before.exercices : [];
  const exercises = Array.isArray(after?.exercices) ? after.exercices : [];
  for (const prior of priorExercises) {
    const next = exercises.find((ex) => ex?.id === prior.id);
    if (prior?.statut === "clos") {
      if (!next && allowDeleteClosed) continue;
      if (!next || next.dateDebut !== prior.dateDebut || next.dateFin !== prior.dateFin) throw new Error(`Période de l’exercice clôturé (${prior.nom}) non modifiable`);
      if (next.statut !== "clos" && !allowReopen) throw new Error(`Réouverture explicite requise pour l’exercice clôturé (${prior.nom})`);
    }
  }
  if (exercises.some((ex) => !isRecord(ex) || !validDate(ex.dateDebut) || !validDate(ex.dateFin) || ex.dateDebut > ex.dateFin || !["ouvert", "clos"].includes(ex.statut))) throw new Error("Période ou statut d’exercice invalide");
  const ordered = [...exercises].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
  for (let i = 1; i < ordered.length; i++) if (ordered[i].dateDebut <= ordered[i - 1].dateFin) throw new Error("Les périodes des exercices ne peuvent pas se chevaucher");
}

export function assertNoClosedExerciseMutation(before, after) {
  const priorExercises = Array.isArray(before?.exercices) ? before.exercices : [];
  const exercises = Array.isArray(after?.exercices) ? after.exercices : [];
  const closed = exercises.filter((ex) => ex?.statut === "clos" && validDate(ex.dateDebut) && validDate(ex.dateFin));
  for (const prior of priorExercises.filter((ex) => ex?.statut === "clos")) {
    const next = exercises.find((ex) => ex?.id === prior.id);
    if (!next || next.dateDebut !== prior.dateDebut || next.dateFin !== prior.dateFin) {
      throw new Error(`Période de l’exercice clôturé (${prior.nom}) non modifiable`);
    }
  }
  if (!closed.length) return;
  for (const path of DATED_COLLECTIONS) {
    const [root, child] = path.includes(".") ? path.split(".") : [path, null];
    const oldRows = child ? before?.[root]?.[child] : before?.[root];
    const newRows = child ? after?.[root]?.[child] : after?.[root];
    const oldMap = new Map((Array.isArray(oldRows) ? oldRows : []).filter(isRecord).map((row, index) => [row.id ?? `#${index}`, row]));
    const newMap = new Map((Array.isArray(newRows) ? newRows : []).filter(isRecord).map((row, index) => [row.id ?? `#${index}`, row]));
    for (const [id, row] of oldMap) {
      const next = newMap.get(id);
      if (next && serialize(row) === serialize(next)) continue;
      assertDateIsOpen(row.date ?? row.dateMiseService ?? row.dateDebut, closed);
      if (next) assertDateIsOpen(next.date ?? next.dateMiseService ?? next.dateDebut, closed);
    }
    for (const [id, row] of newMap) if (!oldMap.has(id)) assertDateIsOpen(row.date ?? row.dateMiseService ?? row.dateDebut, closed);
  }
}
function assertDateIsOpen(date, closed) {
  if (typeof date !== "string" || !date) return;
  const day = date.slice(0, 10);
  const exercise = closed.find((ex) => day >= ex.dateDebut && day <= ex.dateFin);
  if (exercise) throw new Error(`Exercice clôturé (${exercise.nom}) : écriture verrouillée. Réouvrez l’exercice avant modification.`);
}
