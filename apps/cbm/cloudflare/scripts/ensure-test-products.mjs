const apiKey = process.env.CREEM_TEST_API_KEY;
if (!apiKey) throw new Error("CREEM_TEST_API_KEY is required");

const apiBase = "https://test-api.creem.io/v1";
const successUrl = "https://staging.cbm.rekov.co/pricing?checkout=returned";
const definitions = [
  {
    name: "CBM Web Pro — Mensual",
    description: "Suscripción mensual individual para CBM Web Pro. Se renueva cada mes y puede cancelarse desde Creem.",
    price: 1499,
    currency: "USD",
    billing_type: "recurring",
    billing_period: "every-month",
    default_success_url: successUrl,
  },
  {
    name: "CBM Desktop — Licencia perpetua por instalación",
    description: "Licencia perpetua de CBM Desktop por instalación. Pago único, sin renovación. Instalador y activación todavía en preparación.",
    price: 49900,
    currency: "USD",
    billing_type: "onetime",
    default_success_url: successUrl,
  },
];

async function api(path, init) {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      "x-api-key": apiKey,
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Creem test API ${init?.method ?? "GET"} ${path} failed (${response.status}): ${JSON.stringify(payload)}`);
  return payload;
}

const configuredIds = (process.env.CREEM_TEST_PRODUCT_IDS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
let products = [];

if (configuredIds.length) {
  if (configuredIds.length !== 2 || new Set(configuredIds).size !== 2 || configuredIds.some((id) => !/^prod_[A-Za-z0-9]+$/.test(id))) {
    throw new Error("CREEM_TEST_PRODUCT_IDS must contain exactly two distinct Creem test product IDs, comma-separated.");
  }
  const found = [];
  for (const id of configuredIds) {
    const result = await api(`/products?product_id=${encodeURIComponent(id)}`);
    const product = result.product ?? result;
    if (product.id !== id) throw new Error(`Creem returned a different product for ID ${id}.`);
    found.push(product);
  }
  const web = found.find((product) => product.billing_type === "recurring");
  const desktop = found.find((product) => product.billing_type === "onetime");
  if (!web || !desktop || found.length !== 2) throw new Error("The two Creem IDs must be one monthly subscription and one one-time desktop license.");
  if (web.price !== 1499 || web.currency !== "USD" || web.billing_period !== "every-month") {
    throw new Error(`Web Pro must be USD 14.99/month; Creem reports ${web.currency} ${Number(web.price) / 100} (${web.billing_type} ${web.billing_period ?? ""}).`);
  }
  if (desktop.price !== 49900 || desktop.currency !== "USD" || (desktop.billing_period != null && desktop.billing_period !== "once")) {
    throw new Error(`Desktop must be a USD 499 one-time product; Creem reports ${desktop.currency} ${Number(desktop.price) / 100} (${desktop.billing_type} ${desktop.billing_period ?? ""}).`);
  }
  products = [web, desktop];
} else {
  const existing = [];
  for (let page = 1; page <= 20; page += 1) {
    const result = await api(`/products/search?page_number=${page}&page_size=100`);
    existing.push(...(Array.isArray(result.items) ? result.items : []));
    if (!result.pagination?.next_page) break;
  }

  for (const definition of definitions) {
    const matches = existing.filter((product) => product.name === definition.name);
    if (matches.length > 1) throw new Error(`Creem test catalog has duplicate products named ${definition.name}; resolve duplicates in the Creem dashboard first.`);
    let product = matches[0];
    if (product) {
      const same = product.price === definition.price && product.currency === definition.currency
        && product.billing_type === definition.billing_type
        && (product.billing_period ?? null) === (definition.billing_period ?? null);
      if (!same) throw new Error(`Creem test product ${definition.name} exists with different price/billing settings; update it in the Creem dashboard before rerunning.`);
    } else {
      product = await api("/products", { method: "POST", body: JSON.stringify(definition) });
      existing.push(product);
    }
    if (typeof product.id !== "string" || !product.id.startsWith("prod_")) throw new Error(`Creem did not return a valid product ID for ${definition.name}.`);
    products.push(product);
  }
}

process.stdout.write(`${JSON.stringify({ productIds: products.map((product) => product.id), products }, null, 2)}\n`);
