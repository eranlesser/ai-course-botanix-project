import { defineTool } from "eve/tools";
import { z } from "zod";
import { refreshSupplierCatalog } from "../lib/supplier-catalog.ts";

export default defineTool({
  description:
    "Inspect the live local Botanix catalog and rebuild its on-disk selector map. Use this when asked to refresh or diagnose the catalog layout. Supplier lookups already attempt a refresh when needed.",
  inputSchema: z.object({}),
  async execute() {
    return refreshSupplierCatalog();
  },
});
