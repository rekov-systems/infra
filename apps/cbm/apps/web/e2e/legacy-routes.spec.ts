import { expect, test } from "@playwright/test";
import nextConfig from "../next.config";

test("all legacy routes redirect to a live destination", async ({ request }) => {
  const redirects = await nextConfig.redirects?.() ?? [];
  expect(redirects).toHaveLength(100);

  const failures: string[] = [];
  const concurrency = 8;
  for (let offset = 0; offset < redirects.length; offset += concurrency) {
    const batch = redirects.slice(offset, offset + concurrency);
    const outcomes = await Promise.all(batch.map(async ({ source, destination }) => {
      try {
        const response = await request.get(source, { timeout: 30_000 });
        const expected = new URL(destination, "http://localhost:3000");
        const actual = new URL(response.url());
        if (!response.ok() || actual.pathname !== expected.pathname || actual.search !== expected.search) {
          return `${source}: HTTP ${response.status()}, expected destination ${destination}, reached ${actual.pathname}${actual.search}`;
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
