// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

import { POST as adminLogin } from "@/app/api/admin/login/route";
import { POST as adminLogout } from "@/app/api/admin/logout/route";
import { GET as callback } from "@/app/auth/bitrix/callback/route";
import { POST as authLogout } from "@/app/auth/logout/route";
import { publicUrl } from "@/lib/public-url";
import { SITE_URL } from "@/lib/seo/site";

// Reproduces the container: Next builds req.url from HOSTNAME/PORT.
const container = new URL("http://0.0.0.0:3055/auth/bitrix/callback");
const forwarded = { "x-forwarded-host": "dev.avgst.ru", "x-forwarded-proto": "https" };

function request(path: string, headers: Record<string, string> = {}) {
  return new NextRequest(new URL(path, container), { headers });
}

function noEnv() {
  vi.stubEnv("B24_REDIRECT_URI", "");
  vi.stubEnv("PORTAL_URL", "");
}

afterEach(() => vi.unstubAllEnvs());

describe("publicUrl", () => {
  it("prefers B24_REDIRECT_URI", () => {
    vi.stubEnv("B24_REDIRECT_URI", "https://dev.avgst.ru/auth/bitrix/callback");
    vi.stubEnv("PORTAL_URL", "https://portal.example");
    expect(publicUrl("/login?error=oauth", request("/", forwarded)).href)
      .toBe("https://dev.avgst.ru/login?error=oauth");
  });

  it("falls back to PORTAL_URL", () => {
    noEnv();
    vi.stubEnv("PORTAL_URL", "https://portal.example/path");
    expect(publicUrl("/admin/login", request("/", forwarded)).href)
      .toBe("https://portal.example/admin/login");
  });

  it("uses the forwarded host and https by default", () => {
    noEnv();
    expect(publicUrl("/login", request("/", forwarded)).href).toBe("https://dev.avgst.ru/login");
  });

  it("honours the forwarded proto", () => {
    noEnv();
    expect(publicUrl("/login", request("/", { "x-forwarded-host": "dev.avgst.ru", "x-forwarded-proto": "http" })).href)
      .toBe("http://dev.avgst.ru/login");
  });

  it("falls back to SITE_URL", () => {
    noEnv();
    expect(publicUrl("/login").href).toBe(new URL("/login", SITE_URL).href);
  });

  it("ignores unusable env values", () => {
    vi.stubEnv("B24_REDIRECT_URI", "not a url");
    vi.stubEnv("PORTAL_URL", "");
    expect(publicUrl("/login", request("/", forwarded)).href).toBe("https://dev.avgst.ru/login");
  });
});

describe("route redirects", () => {
  const routes: [string, () => Promise<Response>][] = [
    ["bitrix callback", () => callback(request("/auth/bitrix/callback?code=x&state=y"))],
    ["admin login", () => adminLogin(new Request(new URL("/api/admin/login", container), { method: "POST", body: new FormData() }))],
    ["admin logout", () => adminLogout(new Request(new URL("/api/admin/logout", container), { method: "POST" }))],
    ["auth logout", () => authLogout(new NextRequest(new URL("/auth/logout", container), { method: "POST" }))],
  ];

  it.each(routes)("%s never leaks the bind address (env)", async (_, run) => {
    vi.stubEnv("B24_REDIRECT_URI", "https://dev.avgst.ru/auth/bitrix/callback");
    const location = (await run()).headers.get("location")!;
    expect(location.startsWith("https://dev.avgst.ru/")).toBe(true);
    expect(location).not.toContain("0.0.0.0");
    expect(location).not.toContain("3055");
  });

  it.each(routes)("%s never leaks the bind address (forwarded headers)", async (_, run) => {
    noEnv();
    const location = (await run()).headers.get("location")!;
    expect(location.startsWith("https://dev.avgst.ru/")).toBe(true);
    expect(location).not.toContain("0.0.0.0");
    expect(location).not.toContain("3055");
  });

  it("keeps the forwarded headers in the container requests", async () => {
    noEnv();
    const route = () => callback(
      new NextRequest(new URL("/auth/bitrix/callback?code=x&state=y", container), { headers: forwarded }),
    );
    expect((await route()).headers.get("location")).toBe("https://dev.avgst.ru/login?error=state");
  });
});
