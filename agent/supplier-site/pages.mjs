import { suppliers } from "./catalog.mjs";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
});
const credits = [
  [
    "Gotu kola",
    "Centella_asiatica_(gotu_kola),_close-up_of_rounded_leaves_and_small_fruit_clusters_near_the_ground_(SaatPilot).jpg",
  ],
  [
    "German chamomile",
    "Matricaria_recutita_(German_chamomile),_flowers,_close-up_(SaatPilot).jpg",
  ],
  [
    "Holy basil",
    "Ocimum_tenuiflorum_(holy_basil,_tulsi),_leaves_and_flower_spikes_(SaatPilot).jpg",
  ],
  [
    "Lemon balm",
    "Melissa_officinalis_(lemon_balm),_lemon_balm_forming_a_dense_clump_of_bright_green,_toothed_leaves_(SaatPilot).jpg",
  ],
  [
    "Peppermint",
    "Mentha_×_piperita_(peppermint),_peppermint_with_a_lilac_flower_spike_among_dark_green_foliage_(SaatPilot).jpg",
  ],
  [
    "Calendula",
    "Calendula_officinalis_Orange_King_(pot_marigold)_(SaatPilot).jpg",
  ],
  [
    "Common sage",
    "Salvia_officinalis_(common_sage),_close-up_of_violet_two-lipped_flowers_above_grey-green_leaves_(SaatPilot).jpg",
  ],
  [
    "Field of flowering sage",
    "Salvia_officinalis_field.jpg",
    "Daria Sitnikova",
  ],
];
const arrow = '<span class="arrow" aria-hidden="true">↗</span>';
const logo =
  '<span class="brand-mark" aria-hidden="true"></span><span>Field &amp; Petal</span>';

export function renderPage(path, params, { plants, offers }, changedLayout = false) {
  const page = (title, content, nav = "botanicals", status = 200) => ({
    status,
    html: layout(title, content, nav),
  });
  if (path === "/")
    return page("Botanical catalog", home(plants, offers, params));
  if (path === "/suppliers")
    return page("Suppliers", supplierIndex(offers), "suppliers");
  if (path === "/photo-credits")
    return page("Photo credits", photoCredits(), "");
  const [section, id, ...rest] = path.slice(1).split("/");
  if (rest.length === 0 && section === "botanicals") {
    const plant = plants.find((item) => item.id === id);
    if (plant) return page(plant.name, plantPage(plant, offers, params, changedLayout));
  }
  if (rest.length === 0 && section === "suppliers") {
    const supplier = suppliers.find((item) => item.id === id);
    if (supplier)
      return page(supplier.name, supplierPage(supplier, offers), "suppliers");
  }
  if (rest.length === 0 && section === "offers") {
    const offer = offers.find((item) => item.id === id);
    if (offer)
      return page(
        `${offer.plant.name} – ${offer.supplier.name}`,
        offerPage(offer),
      );
  }
  return page(
    "Page unavailable",
    `
    <section class="wrap content">
      <h1>Page unavailable</h1>
      <p><a href="/">Return to the botanical catalog</a></p>
    </section>
  `,
    "",
    404,
  );
}

function layout(title, content, nav) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="application-name" content="Botanical Supplier Hub">
  <meta name="theme-color" content="#f7f6ef">
  <title>${escapeHtml(title)} | Field &amp; Petal</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <a class="skip" href="#content">Skip to content</a>
  <header class="top">
    <div class="wrap header-inner">
      <a class="brand" href="/" aria-label="Field and Petal home">${logo}</a>
      <nav aria-label="Main navigation">
        <a href="/#botanicals"${nav === "botanicals" ? ' aria-current="true"' : ""}>Botanicals</a>
        <a href="/suppliers"${nav === "suppliers" ? ' aria-current="true"' : ""}>Suppliers</a>
      </nav>
    </div>
  </header>
  <main id="content">${content}</main>
  <footer>
    <div class="wrap footer-inner">
      <a class="brand footer-brand" href="/" aria-label="Field and Petal home">${logo}</a>
      <p>Fictional supplier catalog</p>
      <a href="/photo-credits">Photo credits</a>
    </div>
  </footer>
</body>
</html>`;
}

function home(plants, offers, params) {
  const query = (params.get("q") ?? "").trim().slice(0, 100);
  const search = query.toLowerCase().split(/\s+/);
  const visiblePlants = plants.filter((plant) =>
    search.every((term) =>
      `${plant.name} ${plant.botanical}`.toLowerCase().includes(term),
    ),
  );
  return `
    <section class="wrap hero">
      <div class="hero-copy">
        <h1>Botanical<br> supplier catalog</h1>
        <a class="button hero-button" href="#botanicals">Browse botanicals <span aria-hidden="true">↓</span></a>
      </div>
      <img class="hero-image" src="/images/sage-field.webp" alt="Field of flowering sage under a blue sky" fetchpriority="high">
    </section>
    <section class="wrap catalog content" id="botanicals" aria-labelledby="botanicals-title">
      <div class="section-top">
        <h2 id="botanicals-title">Browse botanicals</h2>
        <form class="search" action="/#botanicals">
          <label for="catalog-search" class="visually-hidden">Search botanicals</label>
          <input id="catalog-search" type="search" name="q" value="${escapeHtml(query)}" placeholder="Search botanicals">
          <button type="submit" aria-label="Search"><span class="search-icon" aria-hidden="true"></span></button>
        </form>
      </div>
      ${query ? `<p class="search-result">${visiblePlants.length} result${visiblePlants.length === 1 ? "" : "s"} for “${escapeHtml(query)}” <a href="/#botanicals">Clear search</a></p>` : ""}
      <div class="plant-grid">
        ${visiblePlants.map((plant) => plantCard(plant, offers.filter((offer) => offer.plant.id === plant.id).length)).join("")}
      </div>
    </section>`;
}

function plantCard(plant, offerCount) {
  return `<a class="plant-card" href="/botanicals/${plant.id}">
    ${plantImage(plant, "card-image", "", 'loading="lazy"')}
    <div class="card-copy">
      <h3>${escapeHtml(plant.name)}</h3>
      <i>${escapeHtml(plant.botanical)}</i>
      <span class="offer-count">${offerCount} supplier offers</span>
      ${arrow}
    </div>
  </a>`;
}

function plantImage(plant, cssClass, alt, attributes = "") {
  return `<img class="${cssClass} image-${plant.id}" src="/images/${plant.id}.webp" alt="${escapeHtml(alt)}" ${attributes}>`;
}

function plantPage(plant, offers, params, changedLayout) {
  const listings = offers.filter((offer) => offer.plant.id === plant.id);
  const form = params.get("form") || "";
  const origin = params.get("origin") || "";
  const matches = listings.filter(
    (offer) =>
      (!form || offer.form === form) && (!origin || offer.origin === origin),
  );
  return `
    <div class="wrap content detail">
      ${breadcrumbs(["Botanicals", "/#botanicals"], [plant.name])}
      <section class="plant-heading">
        ${plantImage(plant, "detail-image", plant.name)}
        <div>
          <h1>${escapeHtml(plant.name)}</h1>
          <p class="botanical-name"><i>${escapeHtml(plant.botanical)}</i></p>
        </div>
      </section>
      <section class="listings${changedLayout ? " listings--cards" : ""}" aria-labelledby="offers-title">
        <div class="section-top">
          <h2 id="offers-title">Supplier offers</h2>
          <p class="muted">USD · sold by weight</p>
        </div>
        <form class="offer-filters" method="get" action="/botanicals/${plant.id}#offers-title">
          ${filterSelect(
            "form",
            "Form",
            listings.map((offer) => offer.form),
            form,
          )}
          ${filterSelect(
            "origin",
            "Origin",
            listings.map((offer) => offer.origin),
            origin,
          )}
          <button type="submit">Apply</button>
        </form>
        ${matches.length ? `<p class="quote-terms">Build a quote in 100 g steps. For each supplier, the first 100 g is full price. Each extra 100 g takes another 1% off that supplier’s entire line, up to 5%.</p>` : ""}
        ${matches.length ? offerList(matches, "supplier", changedLayout) : "<p>No matching offers.</p>"}
        ${
          matches.length
            ? `<div class="quote-total"><span>Quote total</span><output id="quote-total">0 g · $0.00</output></div>
        <script type="module" src="/quote.js"></script>`
            : ""
        }
      </section>
    </div>`;
}

function filterSelect(name, label, values, selected) {
  const choices = [...new Set(values)].sort();
  const options = choices.map(
    (value) =>
      `<option${selected === value ? " selected" : ""}>${escapeHtml(value)}</option>`,
  );
  return `<label>${label} <select name="${name}"><option value="">Any</option>${options.join("")}</select></label>`;
}

function supplierIndex(offers) {
  return `
    <section class="wrap content detail">
      ${breadcrumbs(["Botanicals", "/#botanicals"], ["Suppliers"])}
      <h1>Suppliers</h1>
      <ul class="supplier-grid">
        ${suppliers
          .map(
            (supplier) => `
          <li>
            <a href="/suppliers/${supplier.id}" class="supplier-card">
              ${arrow}
              <h2>${escapeHtml(supplier.name)}</h2>
              <span class="offer-count">${offers.filter((offer) => offer.supplier.id === supplier.id).length} offers</span>
            </a>
          </li>`,
          )
          .join("")}
      </ul>
    </section>`;
}

function supplierPage(supplier, offers) {
  return `
    <div class="wrap content detail">
      ${breadcrumbs(["Suppliers", "/suppliers"], [supplier.name])}
      <h1>${escapeHtml(supplier.name)}</h1>
      <section class="listings" aria-labelledby="offers-title">
        <div class="section-top">
          <h2 id="offers-title">Botanical offers</h2>
          <p class="muted">USD · sold by weight</p>
        </div>
        ${offerList(
          offers.filter((offer) => offer.supplier.id === supplier.id),
          "plant",
        )}
      </section>
    </div>`;
}

function offerList(offers, label, changedLayout = false) {
  return `<ul class="offer-list">${offers
    .map((offer) => {
      const { supplier, plant } = offer;
      const title = label === "supplier" ? supplier.name : plant.name;
      const price = unitPrice(offer);
      const stock = `${weight(offer.stockGrams)} in stock`;
      return `<li>
      <a href="/offers/${offer.id}" class="offer-row">
        <div>
          <h3>${escapeHtml(title)}</h3>
          <p class="muted">${offer.form} · ${escapeHtml(offer.origin)}</p>
        </div>
        <div class="offer-row-price">
          ${changedLayout ? `<div class="price"><span>${price}</span></div>` : `<p class="price">${price}</p>`}
          <p class="muted">${changedLayout ? `<span>${stock}</span>` : stock}</p>
        </div>
        ${arrow}
      </a>
      ${label === "supplier" ? quoteControls(offer) : ""}
    </li>`;
    })
    .join("")}</ul>`;
}

function quoteControls(offer) {
  const supplier = escapeHtml(offer.supplier.name);
  return `<div class="quote-line" data-stock="${offer.stockGrams}" data-price="${offer.cents}" data-unit="${offer.supplier.quoteGrams}">
    <div class="quote-buttons">
      <button type="button" data-remove aria-label="Remove 100 g from ${supplier}" disabled>−100 g</button>
      <button type="button" data-add aria-label="Add 100 g from ${supplier}">+100 g</button>
    </div>
    <output aria-label="Quote from ${supplier}">0 g · $0.00</output>
  </div>`;
}

function offerPage(offer) {
  const { plant, supplier } = offer;
  const specifications = [
    ["Stock", weight(offer.stockGrams)],
    ["Form", offer.form],
    ["Country of origin", offer.origin],
  ];
  return `
    <div class="wrap content detail">
      ${breadcrumbs(["Botanicals", "/#botanicals"], [plant.name, `/botanicals/${plant.id}`], [supplier.name])}
      <article class="offer-detail">
        ${plantImage(plant, "offer-image", plant.name)}
        <div class="offer-body">
          <h1>${escapeHtml(plant.name)}</h1>
          <p class="botanical-name"><i>${escapeHtml(plant.botanical)}</i></p>
          <p><a href="/suppliers/${supplier.id}">${escapeHtml(supplier.name)}</a></p>
          <p class="listing-price">${unitPrice(offer)} <span>USD</span></p>
          <dl class="specifications">
            ${specifications.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}
          </dl>
          <p><a href="/botanicals/${plant.id}?form=${encodeURIComponent(offer.form)}&amp;origin=${encodeURIComponent(offer.origin)}#offers-title">Build a quote</a></p>
        </div>
      </article>
    </div>`;
}

function photoCredits() {
  return `<section class="wrap content detail credit-page">
    ${breadcrumbs(["Botanicals", "/#botanicals"], ["Photo credits"])}
    <h1>Photo credits</h1>
    <p>Photos are resized and displayed with variable cropping.</p>
    <ul class="credit-list">
      ${credits
        .map(
          ([name, file, author]) => `<li>
        <a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}">${name}</a>
        <span>${author ?? 'Steffen Bauer (<a href="https://saatpilot.de/">SaatPilot</a>)'} · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></span>
      </li>`,
        )
        .join("")}
    </ul>
  </section>`;
}

function breadcrumbs(...items) {
  return `<nav class="breadcrumbs" aria-label="Breadcrumb"><ol>
    ${items
      .map(([label, href]) =>
        href
          ? `<li><a href="${href}">${escapeHtml(label)}</a></li>`
          : `<li aria-current="page">${escapeHtml(label)}</li>`,
      )
      .join("")}
  </ol></nav>`;
}

function weight(grams) {
  return grams < 1000 ? `${grams} g` : `${grams / 1000} kg`;
}

function unitPrice(offer) {
  const unit =
    offer.supplier.quoteGrams === 1000
      ? "kg"
      : weight(offer.supplier.quoteGrams);
  return `${usd.format(offer.cents / 100)} / ${unit}`;
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}
