import { expect, test } from "@playwright/test";
import nextConfig from "../next.config";

test("all legacy routes redirect to a live destination", async ({ request }) => {
  const redirects = await nextConfig.redirects?.() ?? [];
  expect(redirects).toHaveLength(100);

  const failures: string[] = [];
  const protectedPrefixes = ["/cbm-calculator", "/planner", "/freight-class", "/pallet", "/co2", "/fba", "/dashboard", "/transport", "/tools", "/desktop", "/account"];
  const isProtected = (path: string) => protectedPrefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
  const concurrency = 8;
  for (let offset = 0; offset < redirects.length; offset += concurrency) {
    const batch = redirects.slice(offset, offset + concurrency);
    const outcomes = await Promise.all(batch.map(async ({ source, destination }) => {
      try {
        const response = await request.get(source, { timeout: 30_000 });
        const expected = new URL(destination, "http://localhost:3000");
        const actual = new URL(response.url());
        const protectedDestination = isProtected(expected.pathname);
        const targetPath = protectedDestination ? "/login" : expected.pathname;
        const targetSearch = protectedDestination ? `?next=${encodeURIComponent(`${expected.pathname}${expected.search}`)}` : expected.search;
        if (!response.ok() || actual.pathname !== targetPath || actual.search !== targetSearch) {
          return `${source}: HTTP ${response.status()}, expected destination ${targetPath}${targetSearch}, reached ${actual.pathname}${actual.search}`;
        }
        return null;
      } catch (error) {
        return `${source}: ${error instanceof Error ? error.message : String(error)}`;
      }
    }));
    failures.push(...outcomes.filter((failure): failure is string => failure !== null));
  }

  expect(failures, failures.join("\n")).toEqual([]);
}, 90_000);
