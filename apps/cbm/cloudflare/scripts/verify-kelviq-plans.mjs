const apiKey = process.env.KELVIQ_SERVER_API_KEY;
const webIdentifier = process.env.KELVIQ_WEB_PLAN_IDENTIFIER;
const desktopIdentifier = process.env.KELVIQ_DESKTOP_PLAN_IDENTIFIER;
if (!apiKey || !webIdentifier || !desktopIdentifier) throw new Error("Kelviq Sandbox key and both plan identifiers are required.");
if (webIdentifier === desktopIdentifier) throw new Error("Web Pro and Desktop must use different plan identifiers.");

const baseUrl = "https://sandboxapi.kelviq.com/api/v1";
async function get(path) {
  const response = await fetch(`${baseUrl}${path}`, { headers: { authorization: `Bearer ${apiKey}`, accept: "application/json" } });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Kelviq Sandbox ${path} returned HTTP ${response.status}.`);
  return payload;
}

async function check(identifier, expectedPeriod, expectedAmount, label) {
  const encoded = encodeURIComponent(identifier);
  const [plan, prices] = await Promise.all([
    get(`/catalog/plans/${encoded}/`),
    get(`/catalog/plans/${encoded}/prices/`),
  ]);
  if (plan.identifier !== identifier || plan.isLatest !== true || plan.isArchived === true) throw new Error(`${label} plan is not the published latest plan.`);
  const price = (prices.results ?? []).find((item) => item.enabled !== false && item.priceType === "PAID" && item.currency === "USD");
  const base = price?.chargeCatalogPrice?.find((item) => item.feature == null);
  const charge = base?.charges?.find((item) => item.chargePeriod === expectedPeriod);
  const amount = Number(charge?.priceData?.amount);
  if (!Number.isFinite(amount) || Math.round(amount * 100) !== expectedAmount) throw new Error(`${label} must be USD ${(expectedAmount / 100).toFixed(2)} / ${expectedPeriod}; Kelviq reports ${price?.currency ?? "unknown"} ${Number.isFinite(amount) ? amount : "unknown"}.`);
  if (label === "Desktop" && !(price.taxBehavior === "INCLUSIVE" || price.taxBehavior === "EXCLUSIVE")) throw new Error("Desktop plan needs an explicit inclusive/exclusive tax behavior to support multiple computer licenses per checkout.");
  return { label, amount: `${price.currency} ${amount.toFixed(2)}`, billing: expectedPeriod, identifier };
}

const products = await Promise.all([
  check(webIdentifier, "MONTHLY", 1499, "Web Pro"),
  check(desktopIdentifier, "ONE_TIME", 49900, "Desktop"),
]);
console.log("### Kelviq Sandbox catalog verified");
for (const item of products) console.log(`- ${item.label}: ${item.amount} (${item.billing})`);
