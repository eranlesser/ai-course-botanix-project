import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  CatalogLayoutError,
  catalogUrl,
  discoverOfferSelectors,
  discoverProductSelectors,
  parseCatalogPage,
  productLinks,
  readOffers,
  readProduct,
  selectorMapSchema,
  type SelectorMap,
} from "./supplier-catalog-dom.ts";

type ReadPage = ReturnType<typeof createPageReader>;

let cached: { file: string; revision: string; selectors: SelectorMap } | undefined;
const refreshes = new Map<string, ReturnType<typeof analyzeAndSave>>();

export async function lookupCatalogProducts(flower: string) {
  const file = selectorFile();
  const readPage = createPageReader();
  const saved = await loadSelectors(file);
  if (saved) {
    try {
      return await readProducts(flower, saved, readPage);
    } catch (error) {
      if (!(error instanceof CatalogLayoutError)) throw error;
    }
  }

  const { selectors } = await refreshSelectors(file, readPage);
  return selectors ? readProducts(flower, selectors, readPage) : [];
}

export async function refreshSupplierCatalog() {
  const file = selectorFile();
  const { selectors, productsAnalyzed, offersAnalyzed } = await refreshSelectors(file, createPageReader());
  return {
    status: selectors ? "refreshed" : "no_offers",
    selectorFile: file,
    productsAnalyzed,
    offersAnalyzed,
  };
}

async function readProducts(flower: string, selectors: SelectorMap, readPage: ReadPage) {
  const links = productLinks(await readPage(catalogUrl));
  const terms = flower.toLowerCase().split(/\s+/);
  const matches = links.map(({ anchor, url }) => ({
    ...readProduct(anchor, selectors.product),
    url,
  })).filter((product) => {
    const names = (product.flower + " " + product.botanicalName).toLowerCase();
    return terms.every((term) => names.includes(term));
  });
  return Promise.all(matches.map(async ({ url, ...product }) => ({
    ...product,
    offers: readOffers(await readPage(url), selectors.offer),
  })));
}

function selectorFile() {
  return resolve(process.env.BOTANIX_CATALOG_SELECTOR_FILE || ".eve/supplier-catalog-selectors.json");
}

async function loadSelectors(file: string) {
  try {
    const revision = await fileRevision(file);
    if (cached?.file === file && cached.revision === revision) return cached.selectors;
    const selectors = selectorMapSchema.parse(JSON.parse(await readFile(file, "utf8")));
    cached = { file, revision, selectors };
    return selectors;
  } catch {
    return undefined;
  }
}

async function refreshSelectors(file: string, readPage: ReadPage) {
  const running = refreshes.get(file);
  if (running) return running;
  const refresh = analyzeAndSave(file, readPage);
  refreshes.set(file, refresh);
  try {
    return await refresh;
  } finally {
    refreshes.delete(file);
  }
}

async function analyzeAndSave(file: string, readPage: ReadPage) {
  try {
    const links = productLinks(await readPage(catalogUrl));
    const empty = { selectors: undefined, productsAnalyzed: links.length, offersAnalyzed: 0 };
    if (!links.length) return empty;
    const product = discoverProductSelectors(links[0].anchor);
    const pages = await Promise.all(links.map(async ({ anchor, url }) => {
      readProduct(anchor, product);
      return readPage(url);
    }));
    let offer: SelectorMap["offer"] | undefined;
    for (const page of pages) {
      offer = discoverOfferSelectors(page);
      if (offer) break;
    }
    if (!offer) return empty;
    const selectors = selectorMapSchema.parse({ version: 1, product, offer });
    const offersAnalyzed = pages.reduce(
      (count, page) => count + readOffers(page, selectors.offer).length, 0,
    );
    await saveSelectors(file, selectors);
    return { selectors, productsAnalyzed: links.length, offersAnalyzed };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error("Could not refresh the local supplier catalog selectors. " + message, { cause: error });
  }
}

async function saveSelectors(file: string, selectors: SelectorMap) {
  await mkdir(dirname(file), { recursive: true });
  const temporary = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, JSON.stringify(selectors, null, 2) + "\n", {
      encoding: "utf8", flag: "wx",
    });
    const revision = await fileRevision(temporary);
    await rename(temporary, file);
    cached = { file, revision, selectors };
  } finally {
    await rm(temporary, { force: true }).catch(() => {});
  }
}

async function fileRevision(file: string) {
  const { ino, mtimeMs, size } = await stat(file);
  return [ino, mtimeMs, size].join(":");
}

function createPageReader() {
  // Reuse pages fetched during this call when refreshing and retrying the lookup.
  const pages = new Map<string, Promise<Document>>();
  return (url: URL) => {
    const existing = pages.get(url.href);
    if (existing) return existing;
    const page = fetchPage(url);
    pages.set(url.href, page);
    return page;
  };
}

async function fetchPage(url: URL) {
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  }).catch((cause: unknown) => {
    throw new Error("Could not reach the local supplier catalog at " + catalogUrl.href, { cause });
  });
  if (!response.ok) {
    throw new Error("The local supplier catalog returned HTTP " + response.status + ".");
  }
  return parseCatalogPage(await response.text());
}
