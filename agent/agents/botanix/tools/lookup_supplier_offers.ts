import { defineTool } from "eve/tools";
import { z } from "zod";

const catalogUrl = "http://127.0.0.1:4173/";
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
    const searchUrl = new URL(catalogUrl);
    searchUrl.searchParams.set("q", order.flower);
    const searchPage = await fetchCatalogPage(searchUrl);
    if (!searchPage.includes('<div class="plant-grid">')) {
      throw new Error("The local supplier catalog search results could not be read.");
    }

    // The local site renders these cards and rows on the server.
    const cards = Array.from(searchPage.matchAll(
      /<a class="plant-card" href="(\/botanicals\/[a-z0-9-]+)">([\s\S]*?)<\/a>/g,
    ));
    if (cards.length === 0 && !searchPage.includes('class="search-result">0 results for')) {
      throw new Error("The local supplier catalog flower cards could not be read.");
    }

    const form = order.form?.toLowerCase();
    const origin = order.origin?.toLowerCase();
    const candidates = await Promise.all(cards.map(async ([, path, card]) => {
      const page = await fetchCatalogPage(new URL(path, catalogUrl));
      if (!page.includes('<section class="listings"')) {
        throw new Error("The local supplier catalog offer listings could not be read.");
      }

      const rows = Array.from(page.matchAll(
        /<a href="\/offers\/[a-z0-9-]+" class="offer-row">([\s\S]*?)<\/a>/g,
      ));
      if (rows.length === 0 && !page.includes("<p>No matching offers.</p>")) {
        throw new Error("The local supplier catalog offer rows could not be read.");
      }
      const offers = rows.map(([, row]) => readOffer(row)).filter((offer) =>
        (!form || offer.form === form) &&
        (!origin || offer.origin.toLowerCase() === origin),
      );
      const stockGrams = offers.reduce(
        (grams, offer) => grams + Math.round(offer.stockKg * 1000), 0,
      );
      return {
        flower: readField(card, /<h3>([^<]+)<\/h3>/, "flower name"),
        botanicalName: readField(card, /<i>([^<]+)<\/i>/, "botanical name"),
        totalKgInStock: stockGrams / 1000,
        offers,
      };
    }));

    const products = candidates.filter(({ offers }) => offers.length > 0);
    return resultSchema.parse({ order, products });
  },
});

async function fetchCatalogPage(url: URL) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  }).catch((cause: unknown) => {
    throw new Error("Could not reach the local supplier catalog at " + catalogUrl, { cause });
  });
  if (!response.ok) {
    throw new Error("The local supplier catalog returned HTTP " + response.status + ".");
  }
  const page = await response.text();
  if (!page.includes('<meta name="application-name" content="Botanical Supplier Hub">')) {
    throw new Error("The local address did not return the Botanical Supplier Hub.");
  }
  return page;
}

function readOffer(row: string) {
  const supplier = readField(row, /<h3>([^<]+)<\/h3>/, "supplier");
  const specification = readField(row, /<p class="muted">([^<]+)<\/p>/, "form and origin");
  const [form, origin] = specification.split(" · ");
  if (!form || !origin) {
    throw new Error("The local supplier catalog offer is missing its form or origin.");
  }

  const price = readField(row, /<p class="price">([^<]+)<\/p>/, "unit price");
  const priceParts = price.match(/^\$([\d,.]+)\s*\/\s*(.+)$/);
  if (!priceParts) {
    throw new Error("The local supplier catalog offer has an unexpected USD price.");
  }
  const [, dollars, unit] = priceParts;
  const priceCents = Math.round(Number(dollars.replaceAll(",", "")) * 100);
  const unitGrams = readWeightInGrams(unit);
  if (unitGrams === 0) {
    throw new Error("The local supplier catalog offer has a zero pricing weight.");
  }
  const stock = readField(row, /<p class="muted">([^<]+) in stock<\/p>/, "stock");
  return {
    supplier,
    form: form.toLowerCase(),
    origin,
    pricePer100g: Math.round(priceCents * 100 / unitGrams) / 100,
    stockKg: readWeightInGrams(stock) / 1000,
  };
}

function readWeightInGrams(text: string) {
  if (text === "kg") return 1000;
  const weight = text.match(/^(\d+(?:\.\d+)?)\s*(g|kg)$/);
  if (!weight) {
    throw new Error("The local supplier catalog offer has an unexpected weight.");
  }
  return Number(weight[1]) * (weight[2] === "kg" ? 1000 : 1);
}

function readField(html: string, pattern: RegExp, label: string) {
  const value = html.match(pattern)?.[1];
  if (!value) {
    throw new Error("The local supplier catalog is missing " + label + ".");
  }
  return decodeText(value);
}

function decodeText(text: string) {
  const entities: Record<string, string> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
  };
  return text.trim().replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => entities[entity]);
}
