import { expect, test, type APIRequestContext } from "@playwright/test";

const seeds = [
  "/", "/tools", "/guides", "/articles", "/cbm-calculator", "/planner",
  "/transport", "/pallet", "/dashboard", "/co2", "/fba", "/freight-class",
  "/logistics", "/about-us", "/contact", "/sales", "/legal/terms",
  "/legal/privacy", "/disclaimer",
];
const maxDepth = 2;
const maxRoutes = 400;

function internalPath(href: string): string | null {
  const decoded = href.replaceAll("&amp;", "&").trim();
  if (!decoded || decoded.startsWith("#") || /^(mailto:|tel:|javascript:|data:)/i.test(decoded)) return null;
  let url: URL;
  try {
    url = new URL(decoded, "http://localhost:3000");
  } catch {
    return null;
  }
  if (url.origin !== "http://localhost:3000") return null;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/")) return null;
  if (/\.[a-z0-9]{2,8}$/i.test(url.pathname)) return null;
  return url.pathname || "/";
}

function linksFromHtml(html: string): string[] {
  const links = new Set<string>();
  for (const match of html.matchAll(/\bhref\s*=\s*(["'])(.*?)\1/gi)) {
    const path = internalPath(match[2] ?? "");
    if (path) links.add(path);
  }
  return [...links];
}

async function inspect(request: APIRequestContext, path: string) {
  try {
    const response = await request.get(path, { timeout: 30_000 });
    const html = response.headers()["content-type"]?.includes("text/html") ? await response.text() : "";
    return {
      failure: response.ok() ? null : `${path}: HTTP ${response.status()}`,
      links: linksFromHtml(html),
    };
  } catch (error) {
    return {
      failure: `${path}: ${error instanceof Error ? error.message : String(error)}`,
      links: [],
    };
  }
}

test("internal links from product and content pages resolve locally", async ({ request }) => {
  test.setTimeout(120_000);
  const visited = new Set<string>();
  let frontier = [...new Set(seeds)];
  const failures: string[] = [];

  for (let depth = 0; depth <= maxDepth && frontier.length; depth++) {
    const current = frontier.filter((path) => !visited.has(path));
    current.forEach((path) => visited.add(path));
    expect(visited.size, "internal-link crawl exceeded its safety ceiling").toBeLessThanOrEqual(maxRoutes);

    const results = await Promise.all(current.map((path) => inspect(request, path)));
    failures.push(...results.flatMap((result) => result.failure ? [result.failure] : []));
    if (depth < maxDepth) {
      frontier = [...new Set(results.flatMap((result) => result.links))].filter((path) => !visited.has(path));
    }
  }

  expect(visited.size).toBeGreaterThan(seeds.length);
  console.log(`Checked ${visited.size} reachable internal routes from ${seeds.length} product/content entry points.`);
  expect(failures, failures.join("\n")).toEqual([]);
});
