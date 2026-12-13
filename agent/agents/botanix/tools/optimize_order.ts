import { defineTool } from "eve/tools";
import { z } from "zod";
import { optimizeOrder } from "../lib/optimize-order.js";

export default defineTool({
  description:
    "Find the cheapest way to buy a quantity across supplier offers, in 100 g steps. Pass the offers returned by lookup_supplier_offers. Applies each supplier's volume discount (1% per extra 100 g on that supplier's line, up to 5%). Returns grams, discount and USD total per supplier, the order total, and any shortfall when stock is insufficient.",
  inputSchema: z.object({
    quantityKg: z.number().positive().multipleOf(0.1)
      .describe("Requested quantity in kilograms, in 100 g steps."),
    offers: z.array(z.object({
      supplier: z.string().trim().min(1),
      pricePer100g: z.number().nonnegative(),
      stockKg: z.number().nonnegative(),
    })).describe("Offers from lookup_supplier_offers for one flower."),
  }),
  async execute({ quantityKg, offers }) {
    return optimizeOrder(offers, quantityKg);
  },
});
