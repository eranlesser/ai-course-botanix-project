export type Offer = { supplier: string; pricePer100g: number; stockKg: number };

/** Discount percent for one supplier's line: 1% per 100 g after the first, up to 5%. */
export function discountPercent(units: number) {
  return Math.min(5, Math.max(0, units - 1));
}

/** Cost in cents of buying `units` x 100 g from one offer, rounded like the site's quote. */
export function lineCents(pricePer100g: number, units: number) {
  const priceCents = Math.round(pricePer100g * 100);
  return Math.round((priceCents * units * (100 - discountPercent(units))) / 100);
}

/** How many 100 g units each offer can supply. */
export function stockUnits(offer: Offer) {
  return Math.floor(Math.round(offer.stockKg * 1000) / 100);
}

/**
 * Choose how many 100 g units to buy from each offer.
 *
 * Returns one number per offer, in the same order as `offers`.
 * Contract:
 * - each number is between 0 and stockUnits(offer)
 * - the numbers add up to min(units, total stock units)
 * - offers are filled cheapest price per 100 g first (greedy; not always the lowest total)
 */
export function chooseSplit(offers: Offer[], units: number): number[] {
  // Greedy: fill from the lowest price per 100 g, moving to the next when stock runs out.
  // Ties keep the catalog order.
  const split = offers.map(() => 0);
  const byPrice = offers
    .map((offer, index) => ({ offer, index }))
    .sort((a, b) => a.offer.pricePer100g - b.offer.pricePer100g);
  let remaining = units;
  for (const { offer, index } of byPrice) {
    if (remaining === 0) break;
    const take = Math.min(remaining, stockUnits(offer));
    split[index] = take;
    remaining -= take;
  }
  return split;
}

export function optimizeOrder(offers: Offer[], quantityKg: number) {
  const requestedUnits = Math.round(quantityKg * 10);
  const split = chooseSplit(offers, requestedUnits);
  const lines = offers
    .map((offer, index) => ({ offer, units: split[index] ?? 0 }))
    .filter(({ units }) => units > 0)
    .map(({ offer, units }) => ({
      supplier: offer.supplier,
      grams: units * 100,
      pricePer100g: offer.pricePer100g,
      discountPercent: discountPercent(units),
      totalUsd: lineCents(offer.pricePer100g, units) / 100,
    }));
  const filledUnits = lines.reduce((sum, line) => sum + line.grams / 100, 0);
  const totalCents = lines.reduce((sum, line) => sum + Math.round(line.totalUsd * 100), 0);
  return {
    quantityKg,
    lines,
    totalUsd: totalCents / 100,
    shortfallGrams: (requestedUnits - filledUnits) * 100,
  };
}
