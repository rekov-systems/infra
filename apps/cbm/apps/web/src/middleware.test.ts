import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import articles from "@/content/articles.json";
import { middleware } from "./middleware";

const ACCOUNT_TOKEN = "a".repeat(43);
const ACCOUNT_COOKIE = `cbm_session=${ACCOUNT_TOKEN}`;

function request(path: string, cookie?: string) {
  return new NextRequest(`https://cbm.test${path}`, {
    headers: cookie ? { cookie } : undefined,
  });
}

describe("CBM session route boundaries", () => {
  beforeEach(() => {
    vi.stubEnv("CBM_CLOUD_API_URL", "https://api.cbm.test");
    vi.stubEnv("CBM_CLOUD_API_TOKEN", "internal-test-token");
    vi.stubEnv("SESSION_SECRET", "guest-session-test-secret");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ user: { id: "account-1", email: "user@example.test" } })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends an authenticated account away from marketing and localized articles", async () => {
    const articleSections = [...new Set(articles.map((article) => article.section))];
    const marketingPaths = [
      "/", "/pricing", "/guides/20dc", "/articles", "/about-us", "/contact",
      "/sales", "/info", "/ai", "/logistics", "/languages", "/disclaimer",
      "/legal/terms", ...articleSections.map((section) => `/${section}/session-boundary-check`),
    ];

    for (const path of marketingPaths) {
      const response = await middleware(request(path, ACCOUNT_COOKIE));
      expect(response.status, path).toBe(307);
      expect(response.headers.get("location"), path).toBe("https://cbm.test/dashboard");
    }
  });

  it("keeps private app routes open for that account and redirects the access page", async () => {
    const appResponse = await middleware(request("/planner", ACCOUNT_COOKIE));
    expect(appResponse.status).toBe(200);
    expect(appResponse.headers.get("location")).toBeNull();

    const accessResponse = await middleware(request("/login", ACCOUNT_COOKIE));
    expect(accessResponse.status).toBe(307);
    expect(accessResponse.headers.get("location")).toBe("https://cbm.test/dashboard");
  });

  it("requires the access screen before opening a private app route without a session", async () => {
    const response = await middleware(request("/planner"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://cbm.test/login?next=%2Fplanner");
  });

  it("clears a session only after the account service confirms that it is invalid", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ configured: true, user: null })));

    const response = await middleware(request("/planner", ACCOUNT_COOKIE));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://cbm.test/login?next=%2Fplanner&session=refresh");
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("preserves the account cookie when session validation is temporarily unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("temporarily unavailable", { status: 503 })));

    const appResponse = await middleware(request("/planner?source=account", ACCOUNT_COOKIE));
    expect(appResponse.status).toBe(307);
    expect(appResponse.headers.get("location")).toBe("https://cbm.test/login?session=unavailable&next=%2Fplanner%3Fsource%3Daccount");
    expect(appResponse.headers.get("set-cookie") ?? "").not.toContain("Max-Age=0");

    const marketingResponse = await middleware(request("/pricing", ACCOUNT_COOKIE));
    expect(marketingResponse.status).toBe(307);
    expect(marketingResponse.headers.get("location")).toBe("https://cbm.test/login?session=unavailable");
    expect(marketingResponse.headers.get("set-cookie") ?? "").not.toContain("Max-Age=0");

    const startResponse = await middleware(request("/start", ACCOUNT_COOKIE));
    expect(startResponse.status).toBe(307);
    expect(startResponse.headers.get("location")).toBe("https://cbm.test/login?session=unavailable&next=%2Fplanner");
    expect(startResponse.headers.get("set-cookie") ?? "").not.toContain("Max-Age=0");

    const registerResponse = await middleware(request("/register?buy=desktop", ACCOUNT_COOKIE));
    expect(registerResponse.status).toBe(307);
    expect(registerResponse.headers.get("location")).toBe("https://cbm.test/login?session=unavailable&register=1&buy=desktop");
    expect(registerResponse.headers.get("set-cookie") ?? "").not.toContain("Max-Age=0");
  });

  it("keeps the access page available to retry a temporarily unavailable session check", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("temporarily unavailable", { status: 503 })));

    const firstResponse = await middleware(request("/login?buy=desktop&units=2", ACCOUNT_COOKIE));
    expect(firstResponse.status).toBe(307);
    expect(firstResponse.headers.get("location")).toBe("https://cbm.test/login?session=unavailable&buy=desktop&units=2");
    expect(firstResponse.headers.get("set-cookie") ?? "").not.toContain("Max-Age=0");

    const response = await middleware(request("/login?session=unavailable&buy=desktop&units=2", ACCOUNT_COOKIE));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("set-cookie") ?? "").not.toContain("Max-Age=0");
  });
});
