import { createDocument } from "@mixmark-io/domino";
import { z } from "zod";

export const catalogUrl = new URL("http://127.0.0.1:4173/");

// Paths are relative to a product or offer link and independent of CSS classes.
const selector = z.array(z.object({
  tag: z.string().min(1),
  index: z.number().int().nonnegative(),
})).min(1);
type Selector = z.infer<typeof selector>;

export const selectorMapSchema = z.object({
  version: z.literal(1),
  product: z.object({ name: selector, botanicalName: selector }),
  offer: z.object({
    supplier: selector,
    formAndOrigin: selector,
    price: selector,
    stock: selector,
  }),
});
export type SelectorMap = z.infer<typeof selectorMapSchema>;

export class CatalogLayoutError extends Error {}

const heading = "h1, h2, h3, h4, h5, h6, [role=heading]";
const botanical = "i, em, [data-botanical-name], [class*=botanical], [class*=scientific]";
const formAndOriginPattern = /^([^·•|—]+?)\s+[·•|—]\s+([^·•|—]+)$/;
const pricePattern = /^\$\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:\/|per)\s*((?:\d+(?:\.\d+)?\s*)?kg|\d+(?:\.\d+)?\s*g)(?:\s+USD)?$/i;
const stockPattern = /^(\d+(?:\.\d+)?\s*(?:kg|g))\s+in stock$/i;

export function parseCatalogPage(html: string) {
  const doc = createDocument(html);
  if (doc.querySelector('meta[name="application-name"]')?.getAttribute("content") !== "Botanical Supplier Hub") {
    throw new Error("The local address did not return the Botanical Supplier Hub.");
  }
  return doc;
}

export function productLinks(doc: Document) {
  const links = catalogLinks(doc, /^\/botanicals\/[^/]+\/?$/);
  const grid = doc.querySelector(".plant-grid");
  const emptyGrid = grid && grid.children.length === 0 && !textOf(grid);
  if (!links.length && !emptyGrid) {
    throw new CatalogLayoutError("No botanical product links found on the catalog home page.");
  }
  return links;
}

function offerLinks(doc: Document) {
  const links = catalogLinks(doc, /^\/offers\/[^/]+\/?$/);
  if (!links.length && !Array.from(doc.querySelectorAll("p, [role=status]")).some(
    (element) => /^no (?:matching |supplier )?offers\.?$/i.test(textOf(element)),
  )) {
    throw new CatalogLayoutError("No supplier offer links or empty listing message found.");
  }
  return links;
}

function catalogLinks(doc: Document, route: RegExp) {
  const links = new Map<string, { anchor: Element; url: URL }>();
  for (const anchor of Array.from(doc.querySelectorAll("a[href]"))) {
    const href = anchor.getAttribute("href");
    if (!href || !URL.canParse(href, catalogUrl)) continue;
    const { origin, pathname } = new URL(href, catalogUrl);
    if (origin !== catalogUrl.origin || !route.test(pathname) || links.has(pathname)) continue;
    links.set(pathname, { anchor, url: new URL(pathname, catalogUrl) });
  }
  return Array.from(links.values());
}

export function discoverProductSelectors(card: Element): SelectorMap["product"] {
  return {
    name: discoverField(card, heading, "flower name"),
    botanicalName: discoverField(card, botanical, "botanical name"),
  };
}

export function discoverOfferSelectors(doc: Document): SelectorMap["offer"] | undefined {
  const first = offerLinks(doc)[0];
  if (!first) return;
  const row = first.anchor;
  return {
    supplier: discoverField(row, heading, "supplier"),
    formAndOrigin: discoverField(row, "*", "form and origin", formAndOriginPattern),
    price: discoverField(row, "*", "unit price", pricePattern),
    stock: discoverField(row, "*", "stock", stockPattern),
  };
}

export function readProduct(card: Element, selectors: SelectorMap["product"]) {
  return {
    flower: readField(card, selectors.name, "flower name", heading),
    botanicalName: readField(card, selectors.botanicalName, "botanical name", botanical),
  };
}

export function readOffers(doc: Document, selectors: SelectorMap["offer"]) {
  return offerLinks(doc).map(({ anchor }) => {
    const supplier = readField(anchor, selectors.supplier, "supplier", heading);
    const spec = readField(anchor, selectors.formAndOrigin, "form and origin");
    const price = readField(anchor, selectors.price, "unit price");
    const stock = readField(anchor, selectors.stock, "stock");
    const details = spec.match(formAndOriginPattern);
    const quote = price.match(pricePattern);
    const availability = stock.match(stockPattern);
    if (!details || !quote || !availability) {
      throw new CatalogLayoutError("A supplier offer has unrecognized form, origin, price, or stock.");
    }

    const [, form, origin] = details;
    const [, dollars, weight] = quote;
    const priceCents = Math.round(Number(dollars.replaceAll(",", "")) * 100);
    const unitGrams = weightInGrams(weight);
    const stockGrams = weightInGrams(availability[1]);
    if (unitGrams <= 0 || !Number.isSafeInteger(priceCents) || !Number.isFinite(unitGrams + stockGrams)) {
      throw new CatalogLayoutError("A supplier offer has an invalid price or weight.");
    }
    return {
      supplier,
      form: form.trim().toLowerCase(),
      origin: origin.trim(),
      pricePer100g: Math.round(priceCents * 100 / unitGrams) / 100,
      stockKg: stockGrams / 1000,
    };
  });
}

function discoverField(
  root: Element, candidates: string, label: string, pattern?: RegExp,
): Selector {
  const matches = Array.from(root.querySelectorAll(candidates)).filter((element) => {
    const text = textOf(element);
    return text.length > 0 && (!pattern || pattern.test(text));
  });
  // A wrapper and its child may expose the same text.
  const fields = matches.filter((element) =>
    !matches.some((other) => other !== element && element.contains(other)),
  );
  if (fields.length !== 1) {
    throw new CatalogLayoutError("Could not identify a unique " + label + " in the catalog.");
  }
  const steps: Selector = [];
  for (let element = fields[0]; element !== root;) {
    const parent: Element = element.parentElement!;
    steps.unshift({ tag: element.localName, index: Array.from(parent.children).indexOf(element) });
    element = parent;
  }
  return steps;
}

function readField(root: Element, selector: Selector, label: string, expectedElement?: string) {
  let element = root;
  for (const { tag, index } of selector) {
    const child = element.children.item(index);
    if (!child || child.localName !== tag) {
      throw new CatalogLayoutError("The local supplier catalog layout changed at " + label + ".");
    }
    element = child;
  }
  const text = textOf(element);
  if (!text || (expectedElement && !element.matches(expectedElement))) {
    throw new CatalogLayoutError("The local supplier catalog is missing " + label + ".");
  }
  return text;
}

function textOf(element: Element) {
  return (element.textContent ?? "").trim().replace(/\s+/g, " ");
}

function weightInGrams(weight: string) {
  const number = Number.parseFloat(weight);
  return /kg$/i.test(weight) ? (Number.isNaN(number) ? 1 : number) * 1000 : number;
}
