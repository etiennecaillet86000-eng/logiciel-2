import test from "node:test";
import assert from "node:assert/strict";
import { calculateMonthCA, calculateMixProduitRentabilite, foodCostRatioFromSettings } from "../src/core/utils/projectionMath.ts";
test("le CA utilise tous les couverts, sans taux de remplissage modifiable", () => {
  assert.equal(calculateMonthCA({ couvertsTotal: 20, ticketMoyen: 10, seasonaliteCoeff: 1, jours: 2, scenarioCoeff: 1 }), 400);
});
test("la rentabilité mix utilise implicitement 100 % des couverts", () => {
  const r = calculateMixProduitRentabilite([{ label: "Plats", pctCA: 100, margeBruteAvg: 70 }], 10, 10, 2, 1);
  assert.equal(r.caMensuel, 200);
  assert.ok(Math.abs(r.coutMatiereMensuel - 60) < 1e-9);
});
test("taux de matière moyen des paramètres, neutre à 0 % si absent", () => {
  assert.equal(foodCostRatioFromSettings({ tauxFoodCostParCategorie: [["Plat", 30], ["Boisson", 20]] }), 25);
  assert.equal(foodCostRatioFromSettings(undefined), 0);
});
