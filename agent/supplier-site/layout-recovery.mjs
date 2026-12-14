import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalogUrl, parseCatalogPage, productLinks, readProduct } from "../agents/botanix/lib/supplier-catalog-dom.ts";
import lookupSupplierOffers from "../agents/botanix/tools/lookup_supplier_offers.ts";
import { layoutRecoveryFlag } from "./server.mjs";

const input = lookupSupplierOffers.inputSchema.parse({
  order: { flower: "chamomile", origin: "Croatia", form: "dry" },
});
const args = process.argv.slice(2);
if (args.length === 0) {
  await verifyLayoutRecovery();
} else if (args.length === 1 && args[0] === "--restore") {
  await setLayout("original");
  console.log("Restored the original catalog layout.");
} else {
  throw new Error("Usage: npm run test:layout-recovery [-- --restore]");
}

async function verifyLayoutRecovery() {
  const { layout: initialLayout } = await readLivePage("/");
  const directory = await mkdtemp(join(tmpdir(), "botanix-layout-recovery-"));
  process.env.BOTANIX_CATALOG_SELECTOR_FILE = join(directory, "selectors.json");
  console.log(`Layout recovery artifacts saved in ${directory}`);

  try {
    await setLayout("original");
    const before = await capture(directory, "before", "original");
    assert.ok(before.result.products.some(({ offers }) => offers.length), "Baseline lookup returned no offers");

    await setLayout("changed");
    const after = await capture(directory, "after", "changed");
    assert.equal(after.home, before.home, "The layout check changed the catalog home page");
    assert.deepEqual(after.result, before.result, "Lookup result changed after the HTML edits");
    assert.deepEqual(after.flowerResults, before.flowerResults, "Offer results changed on a flower page");
    assert.notDeepEqual(after.selectors.offer.price, before.selectors.offer.price,
      "Price selector did not change");
    assert.notDeepEqual(after.selectors.offer.stock, before.selectors.offer.stock,
      "Stock selector did not change");
    console.log(`Lookup results match on all ${after.flowerResults.length} flower pages.`);
  } catch (error) {
    await setLayout(initialLayout);
    throw error;
  }

  console.log(`The changed layout is live at ${catalogUrl.href}`);
  console.log("Restore the original layout with npm run test:layout-recovery -- --restore");
}

async function setLayout(layout) {
  if (layout === "original") {
    await rm(layoutRecoveryFlag, { force: true });
  } else {
    await mkdir(new URL(".", layoutRecoveryFlag), { recursive: true });
    await writeFile(layoutRecoveryFlag, "");
  }
}

async function readLivePage(path) {
  const url = new URL(path, catalogUrl);
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  }).catch((cause) => {
    throw new Error(`Could not reach the running supplier site at ${url}. Check that it is running.`, { cause });
  });
  assert.equal(response.status, 200, `Could not load ${url} from the running supplier site`);
  const layout = response.headers.get("X-Botanix-Catalog-Layout");
  assert.ok(layout === "original" || layout === "changed",
    "Restart the supplier site once to load support for the live layout check");
  return { layout, html: await response.text() };
}

async function capture(directory, phase, expectedLayout) {
  const home = await readLivePage("/");
  assert.equal(home.layout, expectedLayout, "Live catalog layout changed during the check");
  await writeFile(join(directory, `${phase}-catalog.html`), home.html);

  const result = await lookupSupplierOffers.execute(input);
  await writeFile(join(directory, `${phase}-lookup.json`), JSON.stringify(result, null, 2) + "\n");
  const selectorSnapshot = join(directory, `${phase}-selectors.json`);
  await copyFile(join(directory, "selectors.json"), selectorSnapshot);
  const selectors = JSON.parse(await readFile(selectorSnapshot, "utf8"));
  const flowerResults = await Promise.all(productLinks(parseCatalogPage(home.html)).map(async ({ anchor, url }) => {
    const { flower } = readProduct(anchor, selectors.product);
    const listing = await readLivePage(url);
    assert.equal(listing.layout, expectedLayout, `Live layout changed for ${flower} during the check`);
    const cards = parseCatalogPage(listing.html).querySelector(".listings--cards");
    assert.equal(Boolean(cards), expectedLayout === "changed", `Unexpected offer layout on ${url.pathname}`);
    const slug = url.pathname.split("/").filter(Boolean).at(-1);
    await writeFile(join(directory, `${phase}-${slug}.html`), listing.html);
    return { path: url.pathname, result: await lookupSupplierOffers.execute({ order: { flower } }) };
  }));
  await writeFile(join(directory, `${phase}-flower-lookups.json`), JSON.stringify(flowerResults, null, 2) + "\n");
  return { home: home.html, result, flowerResults, selectors };
}
