const apiKey = process.env.CREEM_TEST_API_KEY;
if (!apiKey) throw new Error("CREEM_TEST_API_KEY is required");

const apiBase = "https://test-api.creem.io/v1";
const successUrl = "https://staging.cbm.rekov.co/pricing?checkout=returned";
const definitions = [
  {
    name: "CBM Web Pro — Mensual",
    description: "Suscripción mensual individual para CBM Web Pro. Se renueva cada mes y puede administrarse desde Creem.",
    price: 1499,
    currency: "USD",
    billing_type: "recurring",
    billing_period: "every-month",
    default_success_url: successUrl,
  },
  {
    name: "CBM Desktop — Licencia perpetua por instalación",
    description: "Licencia perpetua de CBM Desktop por una instalación. La cantidad comprada representa el número de equipos que podrá activar la cuenta. Instalador y activación todavía en preparación.",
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

const existing = [];
for (let page = 1; page <= 20; page += 1) {
  const result = await api(`/products/search?page_number=${page}&page_size=100`);
  existing.push(...(Array.isArray(result.items) ? result.items : []));
  if (!result.pagination?.next_page) break;
}

const products = [];
for (const definition of definitions) {
  const matches = existing.filter((product) => product.name === definition.name);
  if (matches.length > 1) throw new Error(`Creem test catalog has duplicate products named ${definition.name}; resolve duplicates in the Creem dashboard first.`);
  let product = matches[0];
  if (product) {
    const same = product.price === definition.price && product.currency === definition.currency
      && product.billing_type === definition.billing_type
      && (product.billing_period ?? null) === (definition.billing_period ?? null);
    if (!same) throw new Error(`Creem test product ${definition.name} exists with different price/billing settings; update it in Creem before rerunning.`);
  } else {
    product = await api("/products", { method: "POST", body: JSON.stringify(definition) });
    existing.push(product);
  }
  if (typeof product.id !== "string" || !product.id.startsWith("prod_")) throw new Error(`Creem did not return a valid product ID for ${definition.name}.`);
  products.push({ id: product.id, name: product.name, price: product.price, currency: product.currency, billing_type: product.billing_type, billing_period: product.billing_period ?? null });
}

process.stdout.write(`${JSON.stringify({ productIds: products.map((product) => product.id), products }, null, 2)}\n`);
