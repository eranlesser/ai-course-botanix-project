import { defineTool } from "eve/tools";
import { z } from "zod";
import { lookupCatalogProducts } from "../lib/supplier-catalog.ts";

const requiredText = z.string().trim().min(1);
const orderSchema = z.object({
  flower: requiredText.max(100).describe("Common or botanical name of the flower."),
  form: requiredText.optional().describe("Filter offers by form, such as raw or dry."),
  origin: requiredText.optional().describe("Filter offers by country of origin."),
  quantityKg: z.number().positive().optional()
    .describe("Requested quantity in kilograms."),
});
const resultSchema = z.object({
  order: orderSchema,
  products: z.array(z.object({
    flower: requiredText,
    botanicalName: requiredText,
    totalKgInStock: z.number().nonnegative(),
    offers: z.array(z.object({
      supplier: requiredText,
      form: requiredText,
      origin: requiredText,
      pricePer100g: z.number().nonnegative().multipleOf(0.01),
      stockKg: z.number().nonnegative(),
    })).min(1),
  })),
});

export default defineTool({
  description:
    "Look up a flower order in the local Botanix supplier catalog. Returns only flowers with offers matching the requested form and origin. Offers include base USD price per 100 grams and stock in kilograms. Stock is summed per flower across matching offers. A requested quantity does not exclude suppliers with partial stock.",
  inputSchema: z.object({ order: orderSchema }),
  async execute({ order }) {
    const matches = await lookupCatalogProducts(order.flower);
    const form = order.form?.toLowerCase();
    const origin = order.origin?.toLowerCase();
    const products = [];
    for (const product of matches) {
      const offers = product.offers.filter((offer) =>
        (!form || offer.form === form) &&
        (!origin || offer.origin.toLowerCase() === origin),
      );
      if (!offers.length) continue;
      const stockGrams = offers.reduce(
        (grams, offer) => grams + Math.round(offer.stockKg * 1000), 0,
      );
      products.push({
        ...product,
        totalKgInStock: stockGrams / 1000,
        offers,
      });
    }
    return resultSchema.parse({ order, products });
  },
});
