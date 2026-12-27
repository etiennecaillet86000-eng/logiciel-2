import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateTicketProjection } from '../src/modules/finance/projections/projectionTicketMath.mjs';
const recipes = [{ id: 'r1', prixHT: 10, coutMatiere: 3 }, { id: 'r2', prixHT: 5, coutMatiere: 2 }];
test('calculates daily and weighted weekly ticket and food cost', () => {
  const result = calculateTicketProjection([{ id: 't', name: 'Menu', items: [{ recipeId: 'r1', quantity: 2 }, { recipeId: 'r2', quantity: 1 }], dailyCounts: [2, 0, 1, 0, 0, 0, 0] }], recipes);
  assert.equal(result.types[0].prixHT, 25); assert.equal(result.types[0].coutMatiere, 8);
  assert.equal(result.days[0].caHT, 50); assert.equal(result.weekly.tickets, 3);
  assert.equal(result.weekly.caHT, 75); assert.equal(result.weekly.ticketMoyenHT, 25);
  assert.equal(result.weekly.foodCostPct, 32);
});
test('flags recipes with missing price', () => {
  const result = calculateTicketProjection([{ id: 't', name: 'Test', items: [{ recipeId: 'r', quantity: 1 }], dailyCounts: [1] }], [{ id: 'r', prixHT: 0, coutMatiere: 2 }]);
  assert.deepEqual(result.types[0].recipesWithoutPriceIds, ['r']);
  assert.equal(result.weekly.ticketMoyenHT, 0);
});
test('ignores deleted recipes with warning and handles zero tickets safely', () => {
  const result = calculateTicketProjection([{ id: 't', name: 'Test', items: [{ recipeId: 'gone', quantity: 1 }], dailyCounts: [] }], []);
  assert.deepEqual(result.types[0].missingRecipeIds, ['gone']); assert.equal(result.weekly.ticketMoyenHT, 0);
  assert.equal(result.days[0].foodCostPct, 0);
});
