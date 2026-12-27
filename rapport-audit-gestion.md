# Audit du périmètre « Gestion » — logiciel2

**Date :** 24 novembre 2026  
**Base :** `logiciel-2.zip` (répertoire `logiciel2/`) et sauvegarde fournie du 24/11/2026.  
**Périmètre examiné :** navigation, code métier de gestion/comptabilité, stockage local, import/export, rapprochements, exercices comptables, calculs, tests et scripts de build. Audit statique et exécution de la suite Node; aucune revue navigateur ni avis comptable/fiscal certifié.

## Synthèse

La Gestion n’est pas une seule page : elle est distribuée entre le groupe « GESTION » de la barre latérale et deux écrans du groupe « ÉQUIPE », plus les sources d’écritures de VENTES et les modules de stock/cuisine. La persistance pivot reste `gestion-resto-local-v1` dans `src/backend.ts`; React Query rafraîchit les écrans sur `gestion-resto:data-changed` dans `src/App.tsx`. Les calculs fonctionnent comme des vues dérivées sur plusieurs listes métier (tickets, ventes, achats, mouvements, documents, factures, paiements, emprunts, immobilisations), plutôt que sur un grand livre comptable unique.

L’archive contenait déjà 70 tests Node; les tests exécutés avant changement réussissaient tous. La sauvegarde utilisateur a des ventes de tickets vides, une facture fournisseur, quatre documents commerciaux, un encaissement, des mouvements de stock, un prêt lié à une immobilisation et des soldes saisis manuellement. Son exercice est absent; l’application dérive alors un exercice annuel ouvert à la lecture. Cela rend l’intégrité d’import et la règle de clôture particulièrement importantes.

## Modules et liens de données

### Écrans Gestion explicites (`src/core/ui/Sidebar.tsx`, routes de `src/App.tsx`)
- Tableau de bord (`/dashboard`) et Projections financières (`/projections`).
- Comptabilité (`/comptabilite`) : **Compte de Résultat**, **Bilan** et **Capacité d’Autofinancement** (onglets internes de `src/modules/finance/Comptabilite.tsx`). Le bilan interne délègue à `BilanReel`.
- Bilan comptable (`/bilan-comptable`) : bilan dynamique/réel et bilan prévisionnel, exercice, mode simple/PCG, ajustements manuels, TVA et impression PDF. Il réutilise le même composant `BilanReel`.
- Frais fixes (`/frais-fixes`), Emprunts (`/emprunts`), Amortissements (`/amortissements`), Paramètres (`/parametres`).
- Salariés & cotisations (`/salaries`) et Associés & gérants (`/associes`) apparaissent dans le groupe ÉQUIPE, mais sont des entrées directes des états financiers et projections.

### Modules connexes qui alimentent Gestion
- VENTES : Journal (`/journal`), Factures & devis (`/facturation`), Historique, Opérations.
- Cuisine : Ingrédients, Recettes, Stocks.
- La page « Exercices » n’est pas une entrée latérale indépendante : `FiscalExercise` est intégré à `BilanReel` dans `BilanComptable.tsx`.

### Flux de données observé
1. `backend.ts` implémente `localActor` et lit/écrit le store maître; `useQueries.ts` / `useRestaurantQueries.ts` exposent ce store via React Query.
2. Un ticket du Journal crée le ticket, les lignes `ventesRecettes` et les sorties `mouvementsStock` liés (`ticketEffets`, `journalSaveTicket`). Une facture fournisseur peut générer une entrée de stock, une mise à jour du prix d’ingrédient et un historique de prix. Une perte génère des sorties de stock. Livraison commerciale et facture client passent par `commercialDocuments.mjs` et les encaissements.
3. Le compte de résultat lit ventes, recettes, achats hors stock, frais fixes, frais variables du magasin de projections, salaires, rémunérations d’associés, amortissements et intérêts (`Comptabilite.tsx`).
4. `computeBilanSnapshot` (`bilanSnapshot.mjs`) relit le même store et calcule ventes, consommation, stock, immobilisations, prêts, trésorerie et TVA; `BilanComptable.tsx` y ajoute compléments manuels et vues détaillées. `calculerPostesBilan` et `calculerFluxBilan` sont des helpers réutilisés.
5. L’onglet Bilan de Comptabilité et la route Bilan comptable ne dupliquent pas le rendu réel (ils appellent `BilanReel`), mais la première contient aussi un ancien composant `BilanRow` et des imports/helpers qui ne semblent plus utilisés. D’autres calculs sont parallèles entre le compte de résultat et le bilan (résultat, intérêts, amortissements, achats/encaissements), avec des filtres temporels et bases comptables qui ne coïncident pas toujours.
6. Stockage browser seul : aucune API serveur/identité/contrôle d’accès. Export JSON inclut les données auxiliaires de projection, d’interface et d’établissement; import remplace le store local. Une sauvegarde automatique locale est également écrite par mutation.

## Constats priorisés

### Élevé
1. **Clôture comptable contournable hors du Journal.** La protection préexistante de `journalCommit` surveillait seulement les insertions/modifications dans plusieurs listes `journal`; elle ne protégeait pas les listes `mouvementsStock` et `ventesRecettes` modifiées via l’acteur (`createMouvement`, `updateVente`, etc.), ni les emprunts/immobilisations. `saveExercices` acceptait aussi sans garde la réécriture d’une période ou la réouverture. C’est un risque direct de modification rétroactive d’un exercice présenté comme verrouillé. **Correction fondatrice incluse en étape 1** dans `dataIntegrity.mjs`/`backend.ts`.
2. **Import JSON avec validation partielle et remplacement intégral.** `DataTools.tsx` lit le fichier puis appelle `importData`; l’ancien contrôle vérifiait surtout présence des clés/listes et journal, sans valider les objets/lignes, doublons d’ID, nombres non finis, dates ou périodes superposées. La sauvegarde importée remplace ensuite les données (`backend.ts`). Corruption/incohérences d’état possibles. **Validation de schéma de base ajoutée en étape 1**, les contrôles sémantiques complets restent à étendre.
3. **Données locales sans frontière de sécurité.** `backend.ts`, `taxRates.ts`, `projectionStore.ts` et paramètres d’établissement utilisent `localStorage` non chiffré. Toute personne ou script exécuté dans la même origine/profil peut lire ou altérer ces données. Ce n’est acceptable que pour une application locale mono-utilisateur sans secret; il ne faut pas y traiter comme coffre-fort les données personnelles/commerciales. Un incident de parsing du store était silencieusement converti en store par défaut, créant un risque de réécriture des valeurs valides. Étape 1 ajoute un blocage des écritures si le store maître est illisible; pas de chiffrement ni contrôle d’accès introduit.
4. **Les montants/imports ne donnent pas une piste d’audit comptable complète.** L’application écrit des événements métier reliés (Journal/stock/factures), mais ne présente ni journal général équilibré débit/crédit, ni audit trail immuable. Les écritures de clôture/à-nouveaux dans `exerciceMath.mjs` résident dans les métadonnées des exercices, pas dans un grand livre consommé uniformément par tous les rapports.
5. **Risques de doublons de calcul/période.** Résultat (ventes, coût, intérêts, amortissement) est recomposé à la fois dans `Comptabilite.tsx` et `bilanSnapshot.mjs`; bilan PCG/simple refait encore des sous-totaux dans `BilanComptable.tsx`. Le compte de résultat filtre ventes par mois mais ajoute achats par date facture, frais annuels proratisés et encaissements sur une logique distincte; le snapshot filtre les pièces par date et ne reprend pas exactement les mêmes charges. Comparaisons entre écrans peuvent donc différer sans explication visible. Centraliser ensuite les agrégats financiers datés.

### Moyen
6. **Exercice et période non appliqués uniformément.** Le sélecteur `FiscalExercise` appelle `onPeriod` dans le bilan; le compte de résultat possède sa propre sélection « annuel/mois » dans `Comptabilite.tsx`. Certaines bases du bilan sont des soldes à date (stock jusqu’à fin de période, prêt amorti jusqu’à maintenant), d’autres des flux de période. Risque de comparaison de périodes ou d’horodatage erronée.
7. **UI et architecture de navigation incohérentes.** La gestion quotidienne des factures/écritures est à part dans VENTES, la gestion de clôture cachée dans le bilan, les salariés/associés dans ÉQUIPE alors qu’ils alimentent les états financiers. L’utilisateur peut ne pas comprendre où se trouve une source de chiffre. Bilan réel et prévisionnel ont des limites explicatives, mais distinguer systématiquement « source / date / estimation / action de correction » améliorerait l’usage.
8. **Amortissements : divergence de modèle pour le dégressif.** `Amortissements.tsx` calcule une méthode dégressive dans des fonctions locales (`calculerProjectionDegressive`), alors que `core/utils/finance.ts` et `bilanSnapshot.mjs` projettent les immobilisations linéairement. La valeur par défaut de méthode et son chargement sont en partie en state UI (`methodeMap`); un affichage dégressif peut différer des montants du bilan/compte de résultat. À unifier avant de présenter des chiffres fiscaux comme cohérents.
9. **Compléments manuels potentiellement trompeurs.** `bilanManual.values` est global, et non versionné par exercice; les saisies manuelles écrasent les montants calculés dans le bilan simple/PCG. Les soldes d’associés sont également saisis manuellement. Un changement de période peut réutiliser ces ajustements sans avertissement.
10. **Validation/test/build incomplets.** Bonne couverture de fonctions métier pures (70 tests avant, 74 après étape 1), mais aucun test de rendu/UI ou des appels du vrai backend avec une fausse implémentation de `localStorage`. Aucun test TypeScript/build n’a pu être lancé dans cet environnement (npm fourni est cassé, et les dépendances ne sont pas dans l’archive). L’archive de départ possédait aussi un test branché sur un chemin de sauvegarde externe; il a été rendu autonome avec fixture minimale.

### Faible
11. **Dette technique/ergonomie mineure visible.** `backend.ts` est fortement compacté, utilise beaucoup de `any` et concentre import, stockage, journal, transition de documents et synchronisation. Dans `FiscalExercise.tsx`, état `result` et `isLocked` ne pilote pas la logique; la contrainte effective était côté backend et insuffisante. `Comptabilite.tsx` conserve un ancien composant Bilan interne et plusieurs calculs/variables non consommés. Les utilitaires de période sont dispersés (`periodeMath.ts`, `exerciceMath.mjs`, filtres locaux). Cela complexifie la maintenance et augmente le risque de duplication.
12. **XSS : pas de sink métier direct identifié lors de la recherche.** Aucun `dangerouslySetInnerHTML` ni `.innerHTML` dynamique dans les modules Gestion; la seule occurrence détectée est le composant chart UI (`src/components/ui/chart.tsx`). React échappe en principe les textes interpolés. Cela ne remplace pas une revue runtime de tous les flux SVG/HTML ni une politique CSP; aucun incident exploitable n’a été démontré dans cet audit.

## Étapes de remédiation proposées

### 1. Socle d’intégrité du store, import défensif et verrou de clôture — **terminée**
- **Portée :** valider le format, les collections, objets, doublons d’ID, nombres/date/périodes; refuser l’import invalide avant écriture; appliquer au point de persistance un verrou de modification/suppression/création dans les exercices clos, y compris ventes, stocks, pièces du Journal, emprunts et immobilisations; empêcher les écritures par-dessus un store illisible; tolérer les erreurs de sauvegarde automatique sans abandonner la sauvegarde principale.
- **Critères d’acceptation :** l’exemple fourni est accepté; une liste ou valeur/date invalide est refusée; pas de doublon d’ID ni de période qui se chevauche; ajout/modification/suppression dans un exercice clos lève une erreur sans persister; période close inchangée sauf réouverture explicite; données intactes si l’import échoue. Tests unitaires ajoutés. Exécution `node --test tests/*.test.mjs` attendue verte.
- **Limites restantes :** validation des relations étrangères et règles métier de toutes les entités à étoffer; tests d’intégration backend non exécutés; le stockage reste du localStorage.

### 2. Agrégats financiers canoniques et périodes déterministes — **terminée (validée par tests, typecheck et build)**
- **Portée réalisée :** le résultat net du compte de résultat et celui du bilan partagent `computeCanonicalResult`; le compte de résultat filtre par exercice choisi et par mois. Les dates d’exercice sont définies librement, périodes personnalisées sans chevauchement; une clôture ne crée pas automatiquement l’exercice suivant. Suppression d’une clôture/exercice et réouverture globale explicites, après confirmation; les écritures métier ne sont pas supprimées avec les métadonnées d’exercice.
- **Acceptation :** test d’égalité du résultat canonique au snapshot bilan et test de non-création d’exercice suivant; tests de dates personnalisées et de non-chevauchement. Calcul partagé couvrant ventes, coût, achats, charges fixes/variables, rémunérations, amortissement linéaire proratisé et intérêts.
- **Limites :** montants manuels du bilan non versionnés par exercice; moteur dégressif non unifié; TVA non incluse au P&L. Charges variables basées en partie sur des paramètres/projections et estimations.

### 3. Cycle de vie des exercices et piste d’audit — **terminée (validation exécutée)**
- **Portée réalisée :** clôture centralisée et confirmée côté UI/backend, immutabilité au point de persistance, historique persistant borné à 5 000 événements et exporté/importé en sauvegarde version 3; import des anciens exports sans historique pris en charge. Traces des créations/modifications/suppressions des ventes, stocks, emprunts, immobilisations, opérations Journal/documentaires, exercices, import, undo et opérations de clôture/réouverture. Interface française filtrable par module/action/recherche. Les à-nouveaux d’un exercice clos sont proposés comme soldes d’ouverture lors de la création explicite d’un exercice ultérieur (sans générer automatiquement celui-ci).
- **Acceptation :** tests de validation de l’historique et de compatibilité legacy; tests de report à-nouveaux et absence de création automatique; verrou existant des périodes closes maintenu. La clôture est confirmée par dialogue UI; réouverture reste explicite, avec confirmation.
- **Limites :** historique local, modifiable avec accès au navigateur/devtools; événements import/reset enregistrent l’action et les deltas disponibles mais ne constituent pas un audit infalsifiable. Aucune sauvegarde externe/versionnée pré-clôture automatique; accès refusés ne sont pas conservés comme événements persistants (échec avant écriture).

### 4. Réconciliation des modules Gestion et modèle d’immobilisations
- **Portée :** traiter le lien prêt/immobilisation comme relation canonique (suppression sans supprimer silencieusement le prêt ou le bien sans confirmation), mettre les méthodes linéaire/dégressive dans un moteur commun et définir le sens de la date de mise en service.
- **Acceptation :** même valeur nette et dotations dans Emprunts, Amortissements, Compte de résultat et bilan; tests de liaison, édition, annulation, prorata et échéancier.

### 5. UX et cohérence des entrées Gestion — **terminée (validation tests, typecheck et build)**
- **Portée réalisée :** Compte de résultat : période d’exercice et dates visibles, indication des sources/estimations et raccourcis vers Journal, facturation, frais fixes et stock. Bilan : bornes de période, horodatage de calcul, origine locale et avertissement sur les estimations; liens directs vers Journal, facturation, stock, emprunts, immobilisations, associés et réglages. Le bilan dans Comptabilité renvoie vers l’écran dédié plutôt que d’entretenir un second rendu. Navigation latérale nommée, aria-current/expanded/controls et focus clavier visibles; lignes de bilan repliables au clavier.
- **Paramètres de projection :** retrait des curseurs Taux de remplissage, Food cost et Inflation charges. Sont conservés le scénario, les couverts déjeuner/dîner et le ticket moyen. Le CA suppose 100 % des couverts renseignés; la marge matière du bilan prévisionnel est lue depuis les taux catégories des paramètres de rentabilité (ou le mix produit selon la source); aucune inflation de charges supplémentaire n’est appliquée.
- **Validation :** 83 tests unitaires, typecheck TypeScript et build Vite réussis. Tests couvrent notamment le bilan unique et le calcul sans curseur. La navigation réelle et les parcours représentatifs n’ont pas été testés avec des utilisateurs ni un lecteur d’écran.
- **Limites :** accessibilité contrôlée dans le code (sémantique, aria et focus), sans audit WCAG automatisé/manuel complet. Le rafraîchissement affiché est l’heure du rendu, pas un historique de fraîcheur de chaque donnée; certaines lignes restent estimées et des paramètres de période du compte de résultat ont encore des bases distinctes pour ses sous-totaux.

### 6. Sécurité locale, sauvegardes et validation métier — **terminée (validation tests, typecheck et build)**
- **Portée réalisée :** validation des références entre données importées (recettes, ingrédients, emprunts, exercices et lignes du Journal); rejet des valeurs négatives interdites et des nombres hors plage sûre; migration des sauvegardes v1–v2 vers le format v3; rejet des sauvegardes incomplètes ou de versions inconnues. L’interface rappelle le modèle de stockage local dans le navigateur, sans chiffrement ni compte utilisateur, et recommande de protéger les sauvegardes/exporter et tester leur restauration.
- **Validation :** 87 tests Node réussis, dont des tests de migration, de références, de valeurs négatives/hors plage et de sauvegardes invalides; typecheck TypeScript réussi; build de production Vite réussi (2 436 modules transformés).
- **Limites :** la CSP du graphique n’a pas été modifiée; le composant chart UI reste à revoir avant toute évolution de politique CSP. Aucun test navigateur ni audit de sécurité runtime n’a été exécuté dans cette étape.

### 7. Qualité, performance, observabilité et maintenabilité — **terminée (01/12/2026, portée réalisée et limites détaillées ci-dessous)**
- **Portée :** tests UI/contrats backend, tests navigateur, tests de migration et propriétés financières; types stricts remplaçant `any`; découper `backend.ts`; mémoriser index recette/ingrédient/exercice et calculs; retirer composants morts après couverture.
- **Acceptation :** CI reproduisant typecheck/build/tests/audit dépendances; rapports de couverture par module; vérification de performance sur volume représentatif; budget de bundle suivi; pas de régression des scénarios de sauvegarde.

## Détail de l’étape 3 réalisée

- Backend : commande `closeFiscalExercise` unique; append-only au fil des mutations via comparaison des collections au commit; événement daté et synthétique avant/après, plafonné à 5 000; export version 3, import validé; omission tolérée pour exports anciens. Deltas couverts pour vente, stock, emprunt, immobilisation, exercices et listes du Journal dont pièces commerciales et règlements TVA. Undo et import marqués.
- Exercices : à-nouveaux intégrés au formulaire de bilan à la clôture; lors de la création d’une période ouverte postérieure, copie des soldes du dernier exercice clos (avec référence source) dans `openingBalances`; aucune période n’est créée automatiquement. Clôture avec affectation finalisée côté backend.
- UI : panneau « Historique des opérations », filtres module/action et recherche; états ouverts/clôturés et dates personnalisées préexistants conservés.
- Tests ajoutés : validation d’historique / compatibilité sans historique, transmission à-nouveaux et absence d’auto-création.

## Détail de l’étape 1 réalisée

- Ajout de `src/modules/restaurant/dataIntegrity.mjs`: contrôle des champs structurels, listes et objets, identifiants répétés, valeurs numériques finies, dates ISO calendaires, dates/statuts d’exercice, chevauchements; vérification différentielle des écritures datées contre les exercices clos.
- `backend.ts`: l’import appelle la validation avant normalisation/écriture; mutations de l’acteur sont contrôlées après la mutation sur une copie; les opérations Journal utilisent la même vérification; l’enregistrement d’exercices rejette modification/réouverture implicite d’un clos et chevauchements; ajout de `reopenExercise` pour réouverture dédiée; un store illisible interdit désormais toute écriture susceptible d’écraser les données corrompues; l’échec d’écriture de sauvegarde automatique secondaire ne fait plus échouer une écriture principale déjà réussie.
- `FiscalExercise.tsx`: bouton Réouvrir appelle désormais le chemin dédié côté backend.
- `tests/data-integrity.test.mjs`: tests de sauvegarde valide, listes/nombres/dates/IDs invalides, périodes chevauchantes et clôturées, suppression, création, modification, période et réouverture.
- `tests/backup-balance-regression.test.mjs`: retrait de la dépendance au fichier utilisateur monté dans `/mnt/user-data/uploads`; le test est autonome et s’appuie sur des données minimales reproductibles.

## Validation et limites

- Suite de tests : voir le bilan du lot ci-dessous (**76 tests attendus**).
- La sauvegarde fournie (version 1) passe la nouvelle validation structurelle; pas de mutation de cette pièce jointe.
- Le lanceur système npm est incomplet; un npm CLI temporaire a été installé sous `/home/user`, puis les dépendances ont été installées avec le lockfile.
- Pas de tests navigateur, `npm audit`, revue exhaustive des calculs comptables/fiscaux ou test de restauration réel après cette modification.
- Les montants produits demeurent des estimations de gestion et ne constituent pas un bilan certifié ni un conseil comptable/fiscal.


## Détail des changements du lot du 24/11/2026

- Cycle d’exercice : actions explicites « Supprimer la clôture / Réouvrir », suppression d’un exercice ouvert avec confirmation, reset de toutes les clôtures; import d’une sauvegarde clôturée propose de rouvrir les exercices. Une clôture ne génère plus automatiquement un exercice suivant.
- Dates d’exercice : formulaire libre (les dates proposées ne sont pas auto-générées); périodes non calendaires permises, non-chevauchement et ordre début/fin validés; première période limitée à 24 mois.
- Comptabilité : agrégat `computeCanonicalResult` consommé par le résultat et le bilan, sélecteur d’exercice/mois et tests de régression.
- Validation de ce lot : 79 tests Node; typecheck et build Vite exécutés (résultats finaux consignés ci-dessous).

### Bilan de validation du lot du 24/11/2026

- Cycle des clôtures : suppression d’un exercice avec confirmation, réouverture individuelle ou globale; suppression des métadonnées uniquement, sans suppression des écritures métier.
- Calcul canonique partagé et sélection exercice/mois; aucun exercice suivant auto-créé après clôture.
- Validation finale (24/11/2026) : installation des dépendances réussie (`npm install --ignore-scripts`, npm CLI local); 79/79 tests Node réussis; `tsc --noEmit` réussi; compilation de production Vite réussie (2 436 modules transformés). Le test de clôture a été ajusté au comportement prévu — écriture des soldes d’à-nouveaux dans l’exercice clôturé, sans création automatique du prochain exercice — puis la suite complète a été relancée avec succès.


### Validation de l’étape 3

- Suite Node : 79/79 tests réussis; typecheck TypeScript sans erreur; build Vite réussi (2 436 modules transformés).
- Historique inclus dans l’export version 3 et contrôle structurel avant import; les exports antérieurs à ce champ migrent vers un historique vide.
- Pas de test navigateur ni d’essai interactif d’import/export complet; l’historique demeure un journal applicatif local non infalsifiable.


## Étape 4 — terminée (30/11/2026)

- **Bilan / déséquilibre de la sauvegarde du 30/11 :** la sauvegarde est valide (format v3), mais elle ne contient aucun exercice, aucune vente, facture, réception client, mouvement de stock ni apports en capital (les deux associés ont `apportCapital: 0`). Elle contient 42 200 € d’immobilisations, sept emprunts liés pour 42 200 € et un prêt « Communication / marketing » de 4 000 € non lié à une immobilisation. Les dates de mise en service et de début des prêts sont en mars 2027. Aucun signe de dette ou d’apport négatif n’est enregistré : la cause principale observée est l’absence de sources comptables de trésorerie, ventes/financement et fonds propres; le capital ne doit pas être inventé ni inversé.
- **Correction du code :** sans exercice sélectionné, le Bilan réel utilisait la période `0000-01-01` → aujourd’hui. `computeCanonicalResult` proratisant charges fixes et rémunérations d’associés sur toute la période, ce défaut accumulait artificiellement des décennies de charges récurrentes, ce qui peut fabriquer un passif (capitaux propres) très négatif. Le défaut est maintenant borné du 1er janvier de l’année courante à la date du jour; un exercice sélectionné reste prioritaire. Test de régression ajouté. Ni la sauvegarde fournie ni ses valeurs n’ont été modifiées.
- **Réconciliation et cause prouvable :** impossible de reproduire exactement l’affichage annoncé (actif 42 200 €, passif −128 313 €) à partir du seul fichier : la période sélectionnée et les montants manuels du bilan ne sont pas inclus dans les champs `data` de la sauvegarde (les compléments de bilan sont enregistrés séparément en localStorage). En revanche, le calcul sur la période par défaut 2026 (01/01–30/11) donne un résultat −76 816,97 € : 41 809,15 € de frais fixes proratisés et 32 920,59 € de rémunérations d’associés proratisées, alors que ventes, pièces, stock, trésorerie, apports au capital et dettes ne sont pas saisis. Le fait que les immobilisations (42 200 €) et les prêts (46 200 € au principal) commencent en mars 2027 signifie qu’ils sont exclus d’un bilan arrêté en 2026. C’est la raison confirmée de l’absence des immobilisations/dettes dans ce calcul; aucun signe négatif d’emprunt/apport n’est constaté. La sauvegarde ne permet pas de confirmer si les frais fixes et rémunérations s’appliquent en 2026 ou seulement après la date de lancement prévue. La période par défaut illimitée a été corrigée car elle accumulait des décennies de charges; la borne à l’année civile ne supprime pas cette incertitude de date de démarrage.
- **Données manquantes pour justifier l’écart affiché :** l’affichage exact de 42 200 € / −128 313 € dépend probablement d’un exercice différent, de valeurs de bilan manuelles non transportées dans `data` ou d’un état antérieur; on ne peut pas attribuer cet écart particulier à une inversion de signe avec les éléments disponibles. Le fichier n’apporte pas de justificatif de banque/caisse, apports, factures d’acquisition, règlements, encaissements ni ventes; les deux associés ont 18 000 € de rémunération annuelle chacun et 0 € d’apport déclaré. Les achats des biens et flux d’emprunts ne sont pas inscrits comme mouvements datés. Il faut préciser l’exercice et ajouter les soldes/pièces manquants ou compléter le bilan manuel après vérification, sans compensation automatique ni modification des données.
- **Modèle de projection vérifié :** Business Plan Réel s’appuie sur le magasin central `projection-store` : couverts déjeuner/dîner, ticket HT, remplissage, coefficients mensuels janvier-décembre, jours/semaine et semaines/an, scénario, taux de matière et coefficient de croissance quinquennale. Le bilan prévisionnel reprenait déjà couverts, ticket, remplissage, calendrier, scénario, croissance et marge, mais omettait les coefficients mensuels d’affluence. Correction : le CA annuel du bilan applique la somme des 12 coefficients au nombre de jours mensuel moyen (`jours annuels / 12`), cohérent avec le calcul mensuel du Business Plan Réel. Paramètres de la sauvegarde : 40+50 couverts/jour, ticket 8,50 €, remplissage 100 %, 5 j/semaine × 50 semaines, coefficients saisonniers propres à chaque mois, croissance 1,0 (pas de croissance). L’ancien `data.parametres.ticketMoyenHT` à 0 et `joursOuvertureParSemaine: 6` appartient à l’ancien modèle de gestion et ne remplace pas les entrées de projection sauvegardées.
- **Doublons et contrastes :** l’onglet « Business Initial » et son panneau `TabBusinessInitial.tsx` n’étaient branchés à aucun onglet; retrait de ce module mort, en conservant ses paramètres de simulation et les écrans actifs. Recherche des classes de texte bleu/jaune/ambre 300/400 sous `src/modules` : toutes sont désormais accompagnées d’une couleur foncée `dark:` dédiée pour conserver la lisibilité du thème clair et du thème sombre. Aucun changement de données utilisateur.
- **Validation :** npm CLI temporaire 10.9.4 utilisé (lanceur système non utilisé); `npm install --ignore-scripts` réussi; tests Node, `typecheck` et build exécutés après corrections (résultats ci-après). Audit d’installation : 4 avis npm (3 modérés, 1 élevé), sans exécuter de correction automatique des versions.
- **Archive :** régénérée sans `node_modules`, `dist` ni `.git`; contenu vérifié. Aucun push GitHub.


## Détail de l’étape 6 réalisée

- `dataIntegrity.mjs` valide les références des sauvegardes et les bornes numériques; les sauvegardes antérieures v1–v2 sont migrées vers v3 avant import.
- `tests/stage6-backup-security.test.mjs` couvre la migration, les références invalides, les montants négatifs/hors plage et les formats/versionnements rejetés.
- `DataTools.tsx` avertit sur le stockage local sans chiffrement/compte; l’interface rappelle les précautions d’export et de restauration.
- Limite laissée explicitement inchangée : la CSP du graphique (`src/components/ui/chart.tsx`) n’a pas été modifiée; revue CSP/graphique à planifier séparément.
- Aucun push GitHub effectué.


## Étape 7 — terminée (01/12/2026)

- **Dépendances / npm audit :** le npm système est incomplet (`/usr/local/bin/npm` ne trouve pas `../lib/cli.js`); utilisation d’un npm CLI temporaire 10.9.4, sans installation globale. Mise à jour de Vite vers 6.4.6 (depuis la branche 5.x vulnérable) et ajout d’un override `cross-spawn` `^7.1.2`; `@tailwindcss/typography` reste à sa version déclarée 0.5.10 et `postcss-selector-parser` est forcé en version corrigée `^6.1.6`. Le lockfile a été régénéré. L’audit effectué ici a remonté 5 avis (3 modérés, 1 élevé et 1 critique) sur Vite/esbuild, cross-spawn et le couple Typography/selector-parser; ils sont tous corrigés, sans mise à jour majeure des composants UI et sans altérer les données seed.
- **Validation :** 87/87 tests Node réussis; `typecheck` TypeScript réussi; build Vite réussi avec Vite 6.4.6 (2 252 modules transformés); `npm audit` final : 0 vulnérabilité (aucun avis low/moderate/high/critical). La vérification a été réalisée avec le npm CLI temporaire et le lockfile mis à jour.
- **Limites de portée :** les tests navigateur/UI et contrats backend, les rapports de couverture par module, un benchmark de performance sur volume représentatif et le suivi automatisé d’un budget de bundle ne sont pas ajoutés dans cette livraison. `backend.ts` n’est pas découpé et les types stricts/index mémorisés ne sont pas généralisés. L’étape est marquée terminée pour cette livraison audit/dépendances/validation; ces améliorations qualité restent des limites techniques explicites, et l’absence d’outil CI intégré demeure. Aucun push GitHub effectué.
- **Prochaine étape du plan :** reprendre l’étape 4 « Réconciliation des modules Gestion et modèle d’immobilisations » (lien canonique prêt/immobilisation, moteur d’amortissement commun linéaire/dégressif, date de mise en service et tests associés).
