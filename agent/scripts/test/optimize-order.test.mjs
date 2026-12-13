import assert from "node:assert/strict";
import test from "node:test";
import {
  chooseSplit,
  discountPercent,
  lineCents,
  optimizeOrder,
} from "../../agents/botanix/lib/optimize-order.ts";

// Dry centella from France, as returned by lookup_supplier_offers.
const centella = [
  { supplier: "Alder Creek Botanicals", pricePer100g: 4, stockKg: 1 },
  { supplier: "Juniper & Row", pricePer100g: 1, stockKg: 1.5 },
  { supplier: "Stone Mill Botanicals", pricePer100g: 2, stockKg: 1 },
];

test("discount is 1% per 100 g after the first, capped at 5%", () => {
  assert.deepEqual([1, 2, 3, 6, 7, 20].map(discountPercent), [0, 1, 2, 5, 5, 5]);
});

test("line prices match the reference answer", () => {
  assert.equal(lineCents(1, 15), 1425); // Juniper & Row 1.5 kg
  assert.equal(lineCents(2, 5), 960); // Stone Mill 500 g
});

test("reference order: 2 kg dry centella from France costs $23.85", () => {
  const result = optimizeOrder(centella, 2);
  assert.equal(result.totalUsd, 23.85);
  assert.equal(result.shortfallGrams, 0);
  assert.deepEqual(
    result.lines.map(({ supplier, grams, totalUsd }) => ({ supplier, grams, totalUsd })),
    [
      { supplier: "Juniper & Row", grams: 1500, totalUsd: 14.25 },
      { supplier: "Stone Mill Botanicals", grams: 500, totalUsd: 9.6 },
    ],
  );
});

test("split respects stock and buys exactly what is asked", () => {
  const split = chooseSplit(centella, 20);
  assert.equal(split.length, centella.length);
  assert.equal(split.reduce((a, b) => a + b, 0), 20);
  split.forEach((units, i) => assert.ok(units >= 0 && units <= centella[i].stockKg * 10));
});

test("insufficient stock buys everything and reports the shortfall", () => {
  const result = optimizeOrder(centella, 5);
  assert.equal(result.lines.reduce((sum, line) => sum + line.grams, 0), 3500);
  assert.equal(result.shortfallGrams, 1500);
});

test("no offers returns an empty quote with the whole quantity short", () => {
  assert.deepEqual(optimizeOrder([], 1), {
    quantityKg: 1, lines: [], totalUsd: 0, shortfallGrams: 1000,
  });
});

// TODO(participant): add a case where buying from the cheapest supplier first
// is NOT the cheapest total. Work it out by hand before writing the test.
test.todo("cheapest-first is not always the cheapest total");
